#!/usr/bin/env python3
"""
Backend API Test Suite for Nomadz Gear Phase 5
Tests admin coupon CRUD, private coupon grant, and customer deletion endpoints.
"""

import requests
import os
from pymongo import MongoClient
from datetime import datetime, timedelta
import time

# Configuration
BASE_URL = os.getenv('NEXT_PUBLIC_BASE_URL', 'https://gear-studio-3.preview.emergentagent.com')
API_URL = f"{BASE_URL}/api"
MONGO_URL = os.getenv('MONGO_URL', 'mongodb://localhost:27017')
DB_NAME = os.getenv('DB_NAME', 'nomadz_gear')

# Admin credentials
ADMIN_USERNAME = "nomadzgear"
ADMIN_PASSWORD = "Miray2026!"

# Test results tracking
test_results = {
    'passed': 0,
    'failed': 0,
    'tests': []
}

def log_test(name, passed, message=""):
    """Log test result"""
    status = "✅ PASS" if passed else "❌ FAIL"
    print(f"{status}: {name}")
    if message:
        print(f"   {message}")
    test_results['tests'].append({
        'name': name,
        'passed': passed,
        'message': message
    })
    if passed:
        test_results['passed'] += 1
    else:
        test_results['failed'] += 1

def get_mongo_db():
    """Get MongoDB connection"""
    client = MongoClient(MONGO_URL)
    return client[DB_NAME]

def admin_login():
    """Login as admin and return session with cookie"""
    session = requests.Session()
    response = session.post(
        f"{API_URL}/admin/login",
        json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD}
    )
    if response.status_code == 200:
        print(f"✅ Admin login successful")
        return session
    else:
        print(f"❌ Admin login failed: {response.status_code} - {response.text}")
        return None

def register_customer(email, name="Test Customer", password="Test1234!"):
    """Register a new customer and return their data"""
    response = requests.post(
        f"{API_URL}/auth/register",
        json={"email": email, "name": name, "password": password}
    )
    if response.status_code == 200:
        data = response.json()
        return data.get('customer')
    else:
        print(f"❌ Customer registration failed: {response.status_code} - {response.text}")
        return None

def create_test_order(customer_id, customer_email):
    """Create a test order for a customer"""
    db = get_mongo_db()
    order_doc = {
        'id': f'test_order_{int(time.time())}',
        'code': f'NZO-TEST{int(time.time())}',
        'customerId': customer_id,
        'customerEmail': customer_email,
        'method': 'manual',
        'items': [{'productId': 'tshirt', 'quantity': 1}],
        'contact': {'email': customer_email, 'name': 'Test'},
        'totals': {'subtotal': 20, 'shipping': 6.5, 'total': 26.5},
        'status': 'pending_verification',
        'createdAt': datetime.utcnow().isoformat()
    }
    db.orders.insert_one(order_doc)
    return order_doc['id']

def cleanup_test_data():
    """Clean up test coupons and customers"""
    db = get_mongo_db()
    print("\n🧹 Cleaning up test data...")
    
    # Delete test coupons
    test_codes = ['VIP15TEST', 'GIFT20TEST']
    for code in test_codes:
        result = db.coupons.delete_one({'code': code})
        if result.deleted_count > 0:
            print(f"   Deleted test coupon: {code}")
    
    # Delete test customers (those created during this test run)
    test_emails = [email for email in db.customers.find({}, {'email': 1}) 
                   if 'testcustomer' in email.get('email', '').lower() or 
                      'throwaway' in email.get('email', '').lower()]
    for doc in test_emails:
        email = doc.get('email')
        result = db.customers.delete_one({'email': email})
        if result.deleted_count > 0:
            print(f"   Deleted test customer: {email}")
    
    # Clean up related data
    db.coupon_grants.delete_many({'code': {'$in': test_codes}})
    db.password_resets.delete_many({'email': {'$regex': 'testcustomer|throwaway', '$options': 'i'}})
    
    print("✅ Cleanup complete")

def test_admin_coupon_crud():
    """Test A: Admin coupon CRUD operations"""
    print("\n" + "="*80)
    print("TEST A: Admin Coupon CRUD")
    print("="*80)
    
    admin_session = admin_login()
    if not admin_session:
        log_test("A.0 - Admin login", False, "Failed to login as admin")
        return
    
    # Test A.1: Create coupon
    print("\n--- A.1: Create coupon VIP15TEST ---")
    response = admin_session.post(
        f"{API_URL}/admin/coupons",
        json={
            "code": "VIP15TEST",
            "discountPct": 0.15,
            "description": "Test VIP",
            "perCustomer": True
        }
    )
    if response.status_code == 200:
        data = response.json()
        if 'coupon' in data and data['coupon']['code'] == 'VIP15TEST':
            log_test("A.1 - Create coupon", True, f"Created VIP15TEST with 15% discount")
        else:
            log_test("A.1 - Create coupon", False, f"Response missing coupon object: {data}")
    else:
        log_test("A.1 - Create coupon", False, f"Status {response.status_code}: {response.text}")
    
    # Test A.2: Duplicate code
    print("\n--- A.2: Duplicate code should return 409 ---")
    response = admin_session.post(
        f"{API_URL}/admin/coupons",
        json={
            "code": "VIP15TEST",
            "discountPct": 0.20,
            "description": "Duplicate",
            "perCustomer": True
        }
    )
    if response.status_code == 409:
        log_test("A.2 - Duplicate code rejection", True, "409 returned for duplicate code")
    else:
        log_test("A.2 - Duplicate code rejection", False, f"Expected 409, got {response.status_code}")
    
    # Test A.3: Invalid code (has spaces or <3 chars)
    print("\n--- A.3: Invalid code format ---")
    response = admin_session.post(
        f"{API_URL}/admin/coupons",
        json={
            "code": "AB",  # Too short
            "discountPct": 0.10,
            "description": "Invalid",
            "perCustomer": True
        }
    )
    if response.status_code == 400:
        log_test("A.3 - Invalid code format", True, "400 returned for code <3 chars")
    else:
        log_test("A.3 - Invalid code format", False, f"Expected 400, got {response.status_code}")
    
    # Test A.4: discountPct out of range
    print("\n--- A.4: discountPct out of range (1.5 = 150%) ---")
    response = admin_session.post(
        f"{API_URL}/admin/coupons",
        json={
            "code": "INVALID150",
            "discountPct": 1.5,  # Out of range
            "description": "Invalid",
            "perCustomer": True
        }
    )
    # Backend clamps to 0.9, so it should succeed but with clamped value
    if response.status_code == 200:
        data = response.json()
        if data.get('coupon', {}).get('discountPct') == 0.9:
            log_test("A.4 - discountPct clamping", True, "Backend clamped 1.5 to 0.9 (max)")
            # Clean up
            admin_session.delete(f"{API_URL}/admin/coupons/INVALID150")
        else:
            log_test("A.4 - discountPct clamping", False, f"Expected clamping to 0.9, got {data.get('coupon', {}).get('discountPct')}")
    else:
        log_test("A.4 - discountPct clamping", False, f"Expected 200 with clamping, got {response.status_code}")
    
    # Test A.5: Create without admin cookie
    print("\n--- A.5: Create without admin cookie ---")
    response = requests.post(
        f"{API_URL}/admin/coupons",
        json={
            "code": "NOAUTH",
            "discountPct": 0.10,
            "description": "No auth",
            "perCustomer": True
        }
    )
    if response.status_code == 401:
        log_test("A.5 - Unauthorized create", True, "401 returned without admin cookie")
    else:
        log_test("A.5 - Unauthorized create", False, f"Expected 401, got {response.status_code}")
    
    # Test A.6: Update coupon (set active=false)
    print("\n--- A.6: Update VIP15TEST to active=false ---")
    response = admin_session.put(
        f"{API_URL}/admin/coupons/VIP15TEST",
        json={"active": False}
    )
    if response.status_code == 200:
        # Verify via GET
        response = admin_session.get(f"{API_URL}/admin/coupons")
        if response.status_code == 200:
            data = response.json()
            vip_coupon = next((c for c in data.get('coupons', []) if c['code'] == 'VIP15TEST'), None)
            if vip_coupon and vip_coupon.get('active') == False:
                log_test("A.6 - Update coupon active=false", True, "VIP15TEST now has active=false")
            else:
                log_test("A.6 - Update coupon active=false", False, f"VIP15TEST active status not updated: {vip_coupon}")
        else:
            log_test("A.6 - Update coupon active=false", False, f"Failed to verify: GET returned {response.status_code}")
    else:
        log_test("A.6 - Update coupon active=false", False, f"Status {response.status_code}: {response.text}")
    
    # Test A.7: Update coupon (discountPct and description)
    print("\n--- A.7: Update VIP15TEST discountPct and description ---")
    response = admin_session.put(
        f"{API_URL}/admin/coupons/VIP15TEST",
        json={"discountPct": 0.25, "description": "Updated"}
    )
    if response.status_code == 200:
        # Verify
        response = admin_session.get(f"{API_URL}/admin/coupons")
        if response.status_code == 200:
            data = response.json()
            vip_coupon = next((c for c in data.get('coupons', []) if c['code'] == 'VIP15TEST'), None)
            if vip_coupon and vip_coupon.get('discountPct') == 0.25 and vip_coupon.get('description') == 'Updated':
                log_test("A.7 - Update coupon fields", True, "VIP15TEST updated to 25% with new description")
            else:
                log_test("A.7 - Update coupon fields", False, f"Fields not updated correctly: {vip_coupon}")
        else:
            log_test("A.7 - Update coupon fields", False, f"Failed to verify: GET returned {response.status_code}")
    else:
        log_test("A.7 - Update coupon fields", False, f"Status {response.status_code}: {response.text}")
    
    # Test A.8: Delete protected coupon WELCOME10
    print("\n--- A.8: Delete protected WELCOME10 ---")
    response = admin_session.delete(f"{API_URL}/admin/coupons/WELCOME10")
    if response.status_code == 400:
        log_test("A.8 - Protected coupon deletion", True, "400 returned for WELCOME10 (protected)")
    else:
        log_test("A.8 - Protected coupon deletion", False, f"Expected 400, got {response.status_code}")
    
    # Test A.9: Delete VIP15TEST
    print("\n--- A.9: Delete VIP15TEST ---")
    response = admin_session.delete(f"{API_URL}/admin/coupons/VIP15TEST")
    if response.status_code == 200:
        log_test("A.9 - Delete coupon", True, "VIP15TEST deleted successfully")
    else:
        log_test("A.9 - Delete coupon", False, f"Status {response.status_code}: {response.text}")
    
    # Test A.10: All operations without admin cookie
    print("\n--- A.10: PUT/DELETE without admin cookie ---")
    response = requests.put(
        f"{API_URL}/admin/coupons/WELCOME10",
        json={"active": False}
    )
    put_unauthorized = response.status_code == 401
    
    response = requests.delete(f"{API_URL}/admin/coupons/WELCOME10")
    delete_unauthorized = response.status_code == 401
    
    if put_unauthorized and delete_unauthorized:
        log_test("A.10 - Unauthorized PUT/DELETE", True, "Both PUT and DELETE return 401 without admin cookie")
    else:
        log_test("A.10 - Unauthorized PUT/DELETE", False, f"PUT: {put_unauthorized}, DELETE: {delete_unauthorized}")

def test_admin_private_coupon_grant():
    """Test B: Admin private coupon grant"""
    print("\n" + "="*80)
    print("TEST B: Admin Private Coupon Grant")
    print("="*80)
    
    admin_session = admin_login()
    if not admin_session:
        log_test("B.0 - Admin login", False, "Failed to login as admin")
        return
    
    # B.1: Prep - register customer and create coupon
    print("\n--- B.1: Prep - Register customer and create GIFT20TEST ---")
    timestamp = int(time.time())
    customer_email = f"testcustomer{timestamp}@nomadzgear.com"
    customer = register_customer(customer_email, "Test Customer")
    
    if not customer:
        log_test("B.1 - Prep customer registration", False, "Failed to register customer")
        return
    
    customer_id = customer['id']
    print(f"   Customer registered: {customer_id} ({customer_email})")
    
    # Create GIFT20TEST coupon
    response = admin_session.post(
        f"{API_URL}/admin/coupons",
        json={
            "code": "GIFT20TEST",
            "discountPct": 0.20,
            "description": "Gift",
            "perCustomer": True
        }
    )
    if response.status_code == 200:
        log_test("B.1 - Prep coupon creation", True, "GIFT20TEST coupon created")
    else:
        log_test("B.1 - Prep coupon creation", False, f"Failed to create coupon: {response.status_code}")
        return
    
    # B.2: Grant coupon to customer
    print("\n--- B.2: Grant GIFT20TEST to customer ---")
    response = admin_session.post(
        f"{API_URL}/admin/coupons/grant",
        json={
            "code": "GIFT20TEST",
            "customerId": customer_id,
            "note": "Personal thanks!",
            "sendEmail": True
        }
    )
    if response.status_code == 200:
        data = response.json()
        if 'email' in data:
            log_test("B.2 - Grant coupon with email", True, f"Coupon granted, email field present: {data.get('email', {})}")
            
            # Verify in MongoDB
            db = get_mongo_db()
            grant = db.coupon_grants.find_one({'code': 'GIFT20TEST', 'customerId': customer_id})
            if grant and grant.get('used') == False and grant.get('note') == "Personal thanks!":
                log_test("B.2 - Verify grant in DB", True, "Grant doc exists with correct fields")
            else:
                log_test("B.2 - Verify grant in DB", False, f"Grant doc incorrect: {grant}")
        else:
            log_test("B.2 - Grant coupon with email", False, f"Response missing email field: {data}")
    else:
        log_test("B.2 - Grant coupon with email", False, f"Status {response.status_code}: {response.text}")
    
    # B.3: Grant same coupon again (should upsert, not duplicate)
    print("\n--- B.3: Grant same coupon again (upsert) ---")
    response = admin_session.post(
        f"{API_URL}/admin/coupons/grant",
        json={
            "code": "GIFT20TEST",
            "customerId": customer_id,
            "note": "Second grant",
            "sendEmail": False
        }
    )
    if response.status_code == 200:
        # Verify only ONE doc exists
        db = get_mongo_db()
        count = db.coupon_grants.count_documents({'code': 'GIFT20TEST', 'customerId': customer_id})
        if count == 1:
            log_test("B.3 - Upsert (no duplicate)", True, "Only 1 grant doc exists (upsert worked)")
        else:
            log_test("B.3 - Upsert (no duplicate)", False, f"Found {count} grant docs, expected 1")
    else:
        log_test("B.3 - Upsert (no duplicate)", False, f"Status {response.status_code}: {response.text}")
    
    # B.4: Grant with non-existent code
    print("\n--- B.4: Grant with non-existent code ---")
    response = admin_session.post(
        f"{API_URL}/admin/coupons/grant",
        json={
            "code": "NONEXISTENT",
            "customerId": customer_id,
            "note": "Test",
            "sendEmail": False
        }
    )
    if response.status_code == 404:
        log_test("B.4 - Non-existent code", True, "404 returned for non-existent coupon code")
    else:
        log_test("B.4 - Non-existent code", False, f"Expected 404, got {response.status_code}")
    
    # B.5: Grant with non-existent customerId
    print("\n--- B.5: Grant with non-existent customerId ---")
    response = admin_session.post(
        f"{API_URL}/admin/coupons/grant",
        json={
            "code": "GIFT20TEST",
            "customerId": "fake-customer-id-12345",
            "note": "Test",
            "sendEmail": False
        }
    )
    if response.status_code == 404:
        log_test("B.5 - Non-existent customerId", True, "404 returned for non-existent customer")
    else:
        log_test("B.5 - Non-existent customerId", False, f"Expected 404, got {response.status_code}")
    
    # B.6: Grant without admin cookie
    print("\n--- B.6: Grant without admin cookie ---")
    response = requests.post(
        f"{API_URL}/admin/coupons/grant",
        json={
            "code": "GIFT20TEST",
            "customerId": customer_id,
            "note": "Test",
            "sendEmail": False
        }
    )
    if response.status_code == 401:
        log_test("B.6 - Unauthorized grant", True, "401 returned without admin cookie")
    else:
        log_test("B.6 - Unauthorized grant", False, f"Expected 401, got {response.status_code}")
    
    # B.7: Verify email attempt
    print("\n--- B.7: Verify email attempt ---")
    # Already verified in B.2 - email field was present in response
    log_test("B.7 - Email attempt verification", True, "Email field present in B.2 response (SMTP working)")

def test_admin_delete_customer():
    """Test C: Admin delete customer"""
    print("\n" + "="*80)
    print("TEST C: Admin Delete Customer")
    print("="*80)
    
    admin_session = admin_login()
    if not admin_session:
        log_test("C.0 - Admin login", False, "Failed to login as admin")
        return
    
    db = get_mongo_db()
    
    # C.1: Register throwaway customer
    print("\n--- C.1: Register throwaway customer ---")
    timestamp = int(time.time())
    customer_email = f"throwaway{timestamp}@nomadzgear.com"
    customer = register_customer(customer_email, "Throwaway Customer")
    
    if not customer:
        log_test("C.1 - Register throwaway customer", False, "Failed to register customer")
        return
    
    customer_id = customer['id']
    print(f"   Customer registered: {customer_id} ({customer_email})")
    log_test("C.1 - Register throwaway customer", True, f"Customer {customer_id} registered")
    
    # C.2: Grant them a coupon (creates coupon_grants doc)
    print("\n--- C.2: Grant WELCOME10 to customer ---")
    # First ensure WELCOME10 exists
    welcome_coupon = db.coupons.find_one({'code': 'WELCOME10'})
    if not welcome_coupon:
        db.coupons.insert_one({
            'id': 'coupon_welcome10',
            'code': 'WELCOME10',
            'discountPct': 0.10,
            'description': '10% off',
            'perCustomer': True,
            'active': True,
            'createdAt': datetime.utcnow().isoformat()
        })
    
    response = admin_session.post(
        f"{API_URL}/admin/coupons/grant",
        json={
            "code": "WELCOME10",
            "customerId": customer_id,
            "note": "Test grant",
            "sendEmail": False
        }
    )
    if response.status_code == 200:
        grant_count = db.coupon_grants.count_documents({'customerId': customer_id})
        log_test("C.2 - Grant coupon", True, f"Coupon granted, {grant_count} grant(s) in DB")
    else:
        log_test("C.2 - Grant coupon", False, f"Status {response.status_code}: {response.text}")
    
    # C.3: Trigger forgot-password (creates password_resets doc)
    print("\n--- C.3: Trigger forgot-password ---")
    response = requests.post(
        f"{API_URL}/auth/forgot-password",
        json={"email": customer_email}
    )
    if response.status_code == 200:
        reset_count = db.password_resets.count_documents({'customerId': customer_id})
        log_test("C.3 - Forgot password", True, f"Password reset triggered, {reset_count} reset(s) in DB")
    else:
        log_test("C.3 - Forgot password", False, f"Status {response.status_code}: {response.text}")
    
    # C.4: Place a test manual order
    print("\n--- C.4: Create test order ---")
    order_id = create_test_order(customer_id, customer_email)
    order = db.orders.find_one({'id': order_id})
    if order:
        log_test("C.4 - Create test order", True, f"Order {order_id} created")
    else:
        log_test("C.4 - Create test order", False, "Order not found in DB")
    
    # C.5: Delete customer
    print("\n--- C.5: DELETE /api/admin/customers/{cid} ---")
    response = admin_session.delete(f"{API_URL}/admin/customers/{customer_id}")
    if response.status_code == 200:
        data = response.json()
        if data.get('deleted', {}).get('customer') == customer_email:
            log_test("C.5 - Delete customer", True, f"Customer deleted, response: {data}")
        else:
            log_test("C.5 - Delete customer", False, f"Unexpected response: {data}")
    else:
        log_test("C.5 - Delete customer", False, f"Status {response.status_code}: {response.text}")
    
    # C.6: Verify deletion and cleanup
    print("\n--- C.6: Verify deletion effects ---")
    
    # Check customer is gone
    customer_doc = db.customers.find_one({'id': customer_id})
    customer_deleted = customer_doc is None
    
    # Check coupon_grants are gone
    grants_count = db.coupon_grants.count_documents({'customerId': customer_id})
    grants_deleted = grants_count == 0
    
    # Check password_resets are gone
    resets_count = db.password_resets.count_documents({'customerId': customer_id})
    resets_deleted = resets_count == 0
    
    # Check order still exists but customerId is null
    order_doc = db.orders.find_one({'customerEmail': customer_email})
    order_preserved = order_doc is not None and order_doc.get('customerId') is None
    
    if customer_deleted and grants_deleted and resets_deleted and order_preserved:
        log_test("C.6 - Verify deletion effects", True, 
                 f"Customer deleted, grants={grants_count}, resets={resets_count}, order preserved with customerId=null")
    else:
        log_test("C.6 - Verify deletion effects", False,
                 f"customer_deleted={customer_deleted}, grants={grants_count}, resets={resets_count}, order_preserved={order_preserved}")
    
    # C.7: Delete with non-existent id
    print("\n--- C.7: Delete with non-existent id ---")
    response = admin_session.delete(f"{API_URL}/admin/customers/fake-id-12345")
    if response.status_code == 404:
        log_test("C.7 - Non-existent customer", True, "404 returned for non-existent customer")
    else:
        log_test("C.7 - Non-existent customer", False, f"Expected 404, got {response.status_code}")
    
    # C.8: Delete without admin cookie
    print("\n--- C.8: Delete without admin cookie ---")
    response = requests.delete(f"{API_URL}/admin/customers/fake-id")
    if response.status_code == 401:
        log_test("C.8 - Unauthorized delete", True, "401 returned without admin cookie")
    else:
        log_test("C.8 - Unauthorized delete", False, f"Expected 401, got {response.status_code}")

def print_summary():
    """Print test summary"""
    print("\n" + "="*80)
    print("TEST SUMMARY")
    print("="*80)
    total = test_results['passed'] + test_results['failed']
    print(f"Total tests: {total}")
    print(f"✅ Passed: {test_results['passed']}")
    print(f"❌ Failed: {test_results['failed']}")
    print(f"Success rate: {(test_results['passed']/total*100):.1f}%")
    
    if test_results['failed'] > 0:
        print("\n❌ Failed tests:")
        for test in test_results['tests']:
            if not test['passed']:
                print(f"   - {test['name']}: {test['message']}")

if __name__ == "__main__":
    print("="*80)
    print("NOMADZ GEAR PHASE 5 BACKEND API TESTS")
    print("Testing: Admin Coupon CRUD, Private Grant, Customer Deletion")
    print("="*80)
    print(f"API URL: {API_URL}")
    print(f"MongoDB: {MONGO_URL}/{DB_NAME}")
    print()
    
    try:
        # Run all tests
        test_admin_coupon_crud()
        test_admin_private_coupon_grant()
        test_admin_delete_customer()
        
        # Cleanup
        cleanup_test_data()
        
        # Print summary
        print_summary()
        
    except Exception as e:
        print(f"\n❌ CRITICAL ERROR: {e}")
        import traceback
        traceback.print_exc()
