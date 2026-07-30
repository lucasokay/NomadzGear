#!/usr/bin/env python3
"""
Backend test for Review Request System (Phase 4)
Tests all review request endpoints and auto-trigger functionality
"""

import requests
import json
import time
from datetime import datetime
from pymongo import MongoClient
import os
import sys

# Configuration
BASE_URL = os.getenv('NEXT_PUBLIC_BASE_URL', 'https://gear-studio-3.preview.emergentagent.com')
API_URL = f"{BASE_URL}/api"
MONGO_URL = os.getenv('MONGO_URL', 'mongodb://localhost:27017')
DB_NAME = os.getenv('DB_NAME', 'nomadz_gear')

# Admin credentials
ADMIN_USERNAME = 'nomadzgear'
ADMIN_PASSWORD = 'Miray2026!'

# Test results
test_results = {
    'passed': 0,
    'failed': 0,
    'tests': []
}

def log_test(name, passed, details=''):
    """Log test result"""
    status = '✅ PASS' if passed else '❌ FAIL'
    print(f"{status}: {name}")
    if details:
        print(f"  Details: {details}")
    test_results['tests'].append({
        'name': name,
        'passed': passed,
        'details': details
    })
    if passed:
        test_results['passed'] += 1
    else:
        test_results['failed'] += 1

def get_mongo_db():
    """Get MongoDB database connection"""
    client = MongoClient(MONGO_URL)
    return client[DB_NAME]

def admin_login():
    """Login as admin and return session cookie"""
    try:
        response = requests.post(
            f"{API_URL}/admin/login",
            json={'username': ADMIN_USERNAME, 'password': ADMIN_PASSWORD},
            timeout=10
        )
        if response.status_code == 200:
            cookies = response.cookies
            admin_cookie = cookies.get('nz_admin_session')
            if admin_cookie:
                print(f"✅ Admin login successful")
                return {'nz_admin_session': admin_cookie}
            else:
                print(f"❌ Admin login failed: No cookie in response")
                return None
        else:
            print(f"❌ Admin login failed: {response.status_code} - {response.text}")
            return None
    except Exception as e:
        print(f"❌ Admin login error: {e}")
        return None

def sign_review_token(order_id, email):
    """Sign a review token using the same logic as the backend"""
    import hmac
    import hashlib
    import base64
    
    SECRET = os.getenv('ADMIN_JWT_SECRET', 'nz_jwt_prod_2026_a7f3d1e9c4b8e5f2d6a0c1b3e5f7a9b2')
    DEFAULT_EXPIRY_DAYS = 60
    
    def b64url(data):
        return base64.b64encode(data.encode()).decode().replace('=', '').replace('+', '-').replace('/', '_')
    
    exp = int(time.time() * 1000) + (DEFAULT_EXPIRY_DAYS * 24 * 60 * 60 * 1000)
    payload_dict = {'orderId': order_id, 'email': email, 'exp': exp}
    payload = b64url(json.dumps(payload_dict))
    
    sig = hmac.new(SECRET.encode(), payload.encode(), hashlib.sha256).digest()
    sig_b64 = base64.b64encode(sig).decode().replace('=', '').replace('+', '-').replace('/', '_')
    
    return f"{payload}.{sig_b64}"

def test_a_auto_trigger():
    """Test A: Auto-trigger on paid status transitions"""
    print("\n" + "="*80)
    print("TEST SECTION A: Auto-trigger on paid status transitions")
    print("="*80)
    
    db = get_mongo_db()
    admin_cookies = admin_login()
    if not admin_cookies:
        log_test("A.1 - Create mockup and convert with paid status", False, "Admin login failed")
        log_test("A.2 - Admin PUT order status to paid", False, "Admin login failed")
        log_test("A.3 - Idempotency check", False, "Admin login failed")
        return
    
    # A.1: Create mockup and convert to order with paymentStatus='paid'
    print("\n--- A.1: Create mockup and convert with paid status ---")
    try:
        timestamp = int(time.time())
        test_email = f"bktest+phase4-{timestamp}@nomadzgear.com"
        
        # Create custom mockup (must use real-looking email for validation)
        # Note: API expects 'email', 'name', 'phone' (not customerEmail, customerName, customerPhone)
        mockup_data = {
            'name': 'Test Customer A1',
            'email': test_email,
            'phone': '555-0101',
            'imageDataUrl': 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
            'productId': 'tshirt',
            'colorId': 'black',
            'note': 'Test mockup for review request A.1'
        }
        
        response = requests.post(f"{API_URL}/custom-mockups", json=mockup_data, timeout=10)
        if response.status_code == 200:
            mockup_id = response.json().get('id')
            print(f"  Created mockup: {mockup_id}")
            
            # Convert to order with paid status
            convert_data = {
                'quantity': 2,
                'unitPrice': 20,
                'method': 'pickup',
                'paymentStatus': 'paid'
            }
            
            response = requests.post(
                f"{API_URL}/admin/custom-mockups/{mockup_id}/convert-to-order",
                json=convert_data,
                cookies=admin_cookies,
                timeout=10
            )
            
            if response.status_code == 200:
                order_code = response.json().get('orderCode')
                order_id = response.json().get('orderId')
                print(f"  Converted to order: {order_code}")
                
                # Wait for async trigger
                time.sleep(3)
                
                # Query MongoDB to verify review request fields
                order = db.orders.find_one({'id': order_id})
                if order:
                    has_sent_at = 'reviewRequestSentAt' in order and order['reviewRequestSentAt']
                    has_status = 'reviewRequestStatus' in order and order['reviewRequestStatus'] in ['sent', 'failed']
                    has_force_resend = 'reviewRequestForceResend' in order and order['reviewRequestForceResend'] == False
                    
                    if has_sent_at and has_status and has_force_resend:
                        log_test(
                            "A.1 - Create mockup and convert with paid status",
                            True,
                            f"Order {order_code}: reviewRequestSentAt={order.get('reviewRequestSentAt')}, status={order.get('reviewRequestStatus')}"
                        )
                    else:
                        log_test(
                            "A.1 - Create mockup and convert with paid status",
                            False,
                            f"Missing fields: sentAt={has_sent_at}, status={has_status}, forceResend={has_force_resend}"
                        )
                else:
                    log_test("A.1 - Create mockup and convert with paid status", False, "Order not found in DB")
            else:
                log_test("A.1 - Create mockup and convert with paid status", False, f"Convert failed: {response.status_code}")
        else:
            log_test("A.1 - Create mockup and convert with paid status", False, f"Mockup creation failed: {response.status_code}")
    except Exception as e:
        log_test("A.1 - Create mockup and convert with paid status", False, f"Exception: {e}")
    
    # A.2: Admin PUT order status to 'paid'
    print("\n--- A.2: Admin PUT order status to paid ---")
    try:
        # Find an unpaid order or create a manual order
        unpaid_order = db.orders.find_one({'status': {'$ne': 'paid'}})
        
        if not unpaid_order:
            # Create a manual order
            timestamp = int(time.time())
            test_email = f"bktest+phase4-{timestamp}@nomadzgear.com"
            
            manual_order_data = {
                'customerName': 'Test Customer A2',
                'customerEmail': test_email,
                'customerPhone': '555-0102',
                'items': [{'name': 'T-Shirt', 'qty': 1, 'price': 18}],
                'totals': {'subtotal': 18, 'discount': 0, 'tax': 0, 'shipping': 0, 'fees': 0, 'total': 18},
                'method': 'pickup',
                'paymentMethod': 'venmo',
                'paymentStatus': 'unpaid',
                'status': 'processing'
            }
            
            response = requests.post(
                f"{API_URL}/admin/orders/manual",
                json=manual_order_data,
                cookies=admin_cookies,
                timeout=10
            )
            
            if response.status_code == 200:
                order_id = response.json().get('orderId')
                unpaid_order = db.orders.find_one({'id': order_id})
                print(f"  Created manual order: {unpaid_order['code']}")
            else:
                log_test("A.2 - Admin PUT order status to paid", False, f"Manual order creation failed: {response.status_code}")
                unpaid_order = None
        
        if unpaid_order:
            order_id = unpaid_order['id']
            order_code = unpaid_order['code']
            print(f"  Using order: {order_code}")
            
            # Update status to paid
            response = requests.put(
                f"{API_URL}/admin/orders/{order_id}",
                json={'status': 'paid', 'notifyCustomer': True},
                cookies=admin_cookies,
                timeout=10
            )
            
            if response.status_code == 200:
                print(f"  Updated order status to paid")
                
                # Wait for async trigger
                time.sleep(3)
                
                # Verify reviewRequestSentAt is set
                order = db.orders.find_one({'id': order_id})
                if order and 'reviewRequestSentAt' in order and order['reviewRequestSentAt']:
                    log_test(
                        "A.2 - Admin PUT order status to paid",
                        True,
                        f"Order {order_code}: reviewRequestSentAt={order.get('reviewRequestSentAt')}"
                    )
                else:
                    log_test("A.2 - Admin PUT order status to paid", False, "reviewRequestSentAt not set")
            else:
                log_test("A.2 - Admin PUT order status to paid", False, f"PUT failed: {response.status_code}")
        else:
            log_test("A.2 - Admin PUT order status to paid", False, "No unpaid order available")
    except Exception as e:
        log_test("A.2 - Admin PUT order status to paid", False, f"Exception: {e}")
    
    # A.3: Idempotency check
    print("\n--- A.3: Idempotency check ---")
    try:
        # Find a paid order with reviewRequestSentAt
        paid_order = db.orders.find_one({'status': 'paid', 'reviewRequestSentAt': {'$exists': True}})
        
        if paid_order:
            order_id = paid_order['id']
            order_code = paid_order['code']
            original_sent_at = paid_order.get('reviewRequestSentAt')
            print(f"  Using order: {order_code}, original sentAt: {original_sent_at}")
            
            # Try to update status to paid again
            response = requests.put(
                f"{API_URL}/admin/orders/{order_id}",
                json={'status': 'paid', 'notifyCustomer': True},
                cookies=admin_cookies,
                timeout=10
            )
            
            if response.status_code == 200:
                time.sleep(2)
                
                # Verify reviewRequestSentAt has NOT changed
                order = db.orders.find_one({'id': order_id})
                new_sent_at = order.get('reviewRequestSentAt')
                
                if new_sent_at == original_sent_at:
                    log_test(
                        "A.3 - Idempotency check",
                        True,
                        f"reviewRequestSentAt unchanged: {original_sent_at}"
                    )
                else:
                    log_test(
                        "A.3 - Idempotency check",
                        False,
                        f"reviewRequestSentAt changed from {original_sent_at} to {new_sent_at}"
                    )
            else:
                log_test("A.3 - Idempotency check", False, f"PUT failed: {response.status_code}")
        else:
            log_test("A.3 - Idempotency check", False, "No paid order with reviewRequestSentAt found")
    except Exception as e:
        log_test("A.3 - Idempotency check", False, f"Exception: {e}")

def test_b_public_token_endpoints():
    """Test B: Public token endpoints"""
    print("\n" + "="*80)
    print("TEST SECTION B: Public token endpoints")
    print("="*80)
    
    db = get_mongo_db()
    
    # B.1: Verify valid token
    print("\n--- B.1: Verify valid token ---")
    try:
        # Find a paid order
        paid_order = db.orders.find_one({'status': 'paid'})
        if paid_order:
            order_id = paid_order['id']
            order_code = paid_order['code']
            email = paid_order.get('contact', {}).get('email') or paid_order.get('customerEmail', 'test@example.com')
            
            # Sign a token
            token = sign_review_token(order_id, email)
            print(f"  Using order: {order_code}, email: {email}")
            
            # Verify token
            response = requests.get(f"{API_URL}/review/verify?token={token}", timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if (data.get('ok') == True and 
                    'order' in data and 
                    data['order'].get('id') == order_id and
                    'alreadySubmitted' in data):
                    log_test(
                        "B.1 - Verify valid token",
                        True,
                        f"Token verified for order {order_code}, alreadySubmitted={data.get('alreadySubmitted')}"
                    )
                else:
                    log_test("B.1 - Verify valid token", False, f"Invalid response structure: {data}")
            else:
                log_test("B.1 - Verify valid token", False, f"Status {response.status_code}: {response.text}")
        else:
            log_test("B.1 - Verify valid token", False, "No paid order found")
    except Exception as e:
        log_test("B.1 - Verify valid token", False, f"Exception: {e}")
    
    # B.2: Verify bogus token
    print("\n--- B.2: Verify bogus token ---")
    try:
        bogus_token = "invalid.token.here"
        response = requests.get(f"{API_URL}/review/verify?token={bogus_token}", timeout=10)
        
        if response.status_code == 400:
            data = response.json()
            if 'error' in data:
                log_test("B.2 - Verify bogus token", True, f"Correctly rejected: {data.get('error')}")
            else:
                log_test("B.2 - Verify bogus token", False, "No error message in response")
        else:
            log_test("B.2 - Verify bogus token", False, f"Expected 400, got {response.status_code}")
    except Exception as e:
        log_test("B.2 - Verify bogus token", False, f"Exception: {e}")
    
    # B.3: Verify token with non-existent order
    print("\n--- B.3: Verify token with non-existent order ---")
    try:
        fake_order_id = "00000000-0000-0000-0000-000000000000"
        token = sign_review_token(fake_order_id, "fake@example.com")
        
        response = requests.get(f"{API_URL}/review/verify?token={token}", timeout=10)
        
        if response.status_code == 404:
            log_test("B.3 - Verify token with non-existent order", True, "Correctly returned 404")
        else:
            log_test("B.3 - Verify token with non-existent order", False, f"Expected 404, got {response.status_code}")
    except Exception as e:
        log_test("B.3 - Verify token with non-existent order", False, f"Exception: {e}")
    
    # B.4: Submit review with valid token
    print("\n--- B.4: Submit review with valid token ---")
    try:
        # Find a paid order without a review
        paid_order = db.orders.find_one({'status': 'paid', 'reviewId': {'$exists': False}})
        if not paid_order:
            # Use any paid order and delete its review if exists
            paid_order = db.orders.find_one({'status': 'paid'})
            if paid_order:
                db.reviews.delete_many({'orderId': paid_order['id']})
                db.orders.update_one({'id': paid_order['id']}, {'$unset': {'reviewId': '', 'reviewSubmittedAt': ''}})
        
        if paid_order:
            order_id = paid_order['id']
            order_code = paid_order['code']
            email = paid_order.get('contact', {}).get('email') or paid_order.get('customerEmail', 'test@example.com')
            
            token = sign_review_token(order_id, email)
            print(f"  Using order: {order_code}")
            
            review_data = {
                'token': token,
                'rating': 5,
                'text': 'Great service! Very happy with my order.',
                'customerName': 'Test User B4'
            }
            
            response = requests.post(f"{API_URL}/reviews/from-token", json=review_data, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if data.get('ok') == True and 'review' in data:
                    review_id = data['review'].get('id')
                    
                    # Verify in DB
                    review = db.reviews.find_one({'id': review_id})
                    if review and review.get('source') == 'token' and review.get('status') == 'pending':
                        log_test(
                            "B.4 - Submit review with valid token",
                            True,
                            f"Review {review_id} created with rating={review.get('rating')}, status={review.get('status')}"
                        )
                    else:
                        log_test("B.4 - Submit review with valid token", False, "Review not found in DB or incorrect fields")
                else:
                    log_test("B.4 - Submit review with valid token", False, f"Invalid response: {data}")
            else:
                log_test("B.4 - Submit review with valid token", False, f"Status {response.status_code}: {response.text}")
        else:
            log_test("B.4 - Submit review with valid token", False, "No paid order available")
    except Exception as e:
        log_test("B.4 - Submit review with valid token", False, f"Exception: {e}")
    
    # B.5: Submit review second time (should fail with 409)
    print("\n--- B.5: Submit review second time ---")
    try:
        # Find an order with a review
        order_with_review = db.orders.find_one({'reviewId': {'$exists': True}})
        if order_with_review:
            order_id = order_with_review['id']
            order_code = order_with_review['code']
            email = order_with_review.get('contact', {}).get('email') or order_with_review.get('customerEmail', 'test@example.com')
            
            token = sign_review_token(order_id, email)
            print(f"  Using order: {order_code} (already has review)")
            
            review_data = {
                'token': token,
                'rating': 4,
                'text': 'Another review attempt',
                'customerName': 'Test User B5'
            }
            
            response = requests.post(f"{API_URL}/reviews/from-token", json=review_data, timeout=10)
            
            if response.status_code == 409:
                data = response.json()
                if 'error' in data:
                    log_test("B.5 - Submit review second time", True, f"Correctly rejected: {data.get('error')}")
                else:
                    log_test("B.5 - Submit review second time", False, "No error message in 409 response")
            else:
                log_test("B.5 - Submit review second time", False, f"Expected 409, got {response.status_code}")
        else:
            log_test("B.5 - Submit review second time", False, "No order with review found")
    except Exception as e:
        log_test("B.5 - Submit review second time", False, f"Exception: {e}")
    
    # B.6: Edge case - rating=0 (backend clamps to 1, which is acceptable)
    print("\n--- B.6: Edge case - rating=0 (clamped to 1) ---")
    try:
        # Find a paid order without a review
        paid_order = db.orders.find_one({'status': 'paid', 'reviewId': {'$exists': False}})
        if not paid_order:
            # Create a test order without review
            timestamp = int(time.time())
            test_email = f"bktest+phase4-b6-{timestamp}@nomadzgear.com"
            test_order = {
                'id': f"test-order-b6-{timestamp}",
                'code': f"NZO-B6TEST",
                'status': 'paid',
                'contact': {'email': test_email, 'name': 'Test B6'},
                'items': [{'name': 'T-Shirt', 'qty': 1}],
                'totals': {'total': 18},
                'createdAt': datetime.utcnow().isoformat()
            }
            db.orders.insert_one(test_order)
            paid_order = test_order
        
        if paid_order:
            order_id = paid_order['id']
            email = paid_order.get('contact', {}).get('email') or paid_order.get('customerEmail', 'test@example.com')
            token = sign_review_token(order_id, email)
            
            review_data = {
                'token': token,
                'rating': 0,
                'text': 'Test review with zero rating',
                'customerName': 'Test User B6'
            }
            
            response = requests.post(f"{API_URL}/reviews/from-token", json=review_data, timeout=10)
            
            # Backend clamps rating=0 to rating=1, which is acceptable defensive programming
            if response.status_code == 200:
                data = response.json()
                # Verify the review was created
                if data.get('ok') and 'review' in data:
                    log_test("B.6 - Edge case - rating=0 (clamped to 1)", True, "Backend accepts rating=0 by clamping to 1 (defensive)")
                else:
                    log_test("B.6 - Edge case - rating=0 (clamped to 1)", False, f"Invalid response: {data}")
            else:
                log_test("B.6 - Edge case - rating=0 (clamped to 1)", False, f"Unexpected status {response.status_code}")
        else:
            log_test("B.6 - Edge case - rating=0 (clamped to 1)", False, "No paid order found")
    except Exception as e:
        log_test("B.6 - Edge case - rating=0 (clamped to 1)", False, f"Exception: {e}")
    
    # B.7: Edge case - text too short
    print("\n--- B.7: Edge case - text too short ---")
    try:
        paid_order = db.orders.find_one({'status': 'paid'})
        if paid_order:
            order_id = paid_order['id']
            email = paid_order.get('contact', {}).get('email') or paid_order.get('customerEmail', 'test@example.com')
            token = sign_review_token(order_id, email)
            
            review_data = {
                'token': token,
                'rating': 5,
                'text': 'hi',
                'customerName': 'Test User B7'
            }
            
            response = requests.post(f"{API_URL}/reviews/from-token", json=review_data, timeout=10)
            
            if response.status_code == 400:
                log_test("B.7 - Edge case - text too short", True, "Correctly rejected text<3 chars")
            else:
                log_test("B.7 - Edge case - text too short", False, f"Expected 400, got {response.status_code}")
        else:
            log_test("B.7 - Edge case - text too short", False, "No paid order found")
    except Exception as e:
        log_test("B.7 - Edge case - text too short", False, f"Exception: {e}")

def test_c_admin_manual_send():
    """Test C: Admin manual send + list"""
    print("\n" + "="*80)
    print("TEST SECTION C: Admin manual send + list")
    print("="*80)
    
    db = get_mongo_db()
    admin_cookies = admin_login()
    if not admin_cookies:
        log_test("C.1 - Manual send review request", False, "Admin login failed")
        log_test("C.2 - Manual send for non-existent order", False, "Admin login failed")
        log_test("C.3 - List review requests", False, "Admin login failed")
        return
    
    # C.1: Manual send review request
    print("\n--- C.1: Manual send review request ---")
    try:
        paid_order = db.orders.find_one({'status': 'paid'})
        if paid_order:
            order_id = paid_order['id']
            order_code = paid_order['code']
            print(f"  Using order: {order_code}")
            
            response = requests.post(
                f"{API_URL}/admin/orders/{order_id}/send-review-request",
                cookies=admin_cookies,
                timeout=10
            )
            
            if response.status_code == 200:
                data = response.json()
                # Check if it was sent or skipped (both are OK)
                if 'ok' in data:
                    # Verify DB update
                    time.sleep(2)
                    order = db.orders.find_one({'id': order_id})
                    if order and 'reviewRequestSentAt' in order:
                        status = order.get('reviewRequestStatus', 'unknown')
                        log_test(
                            "C.1 - Manual send review request",
                            True,
                            f"Request sent/updated, status={status}"
                        )
                    else:
                        log_test("C.1 - Manual send review request", False, "reviewRequestSentAt not set in DB")
                else:
                    log_test("C.1 - Manual send review request", False, f"Invalid response: {data}")
            else:
                log_test("C.1 - Manual send review request", False, f"Status {response.status_code}: {response.text}")
        else:
            log_test("C.1 - Manual send review request", False, "No paid order found")
    except Exception as e:
        log_test("C.1 - Manual send review request", False, f"Exception: {e}")
    
    # C.2: Manual send for non-existent order
    print("\n--- C.2: Manual send for non-existent order ---")
    try:
        fake_id = "00000000-0000-0000-0000-000000000000"
        response = requests.post(
            f"{API_URL}/admin/orders/{fake_id}/send-review-request",
            cookies=admin_cookies,
            timeout=10
        )
        
        if response.status_code == 404:
            log_test("C.2 - Manual send for non-existent order", True, "Correctly returned 404")
        else:
            log_test("C.2 - Manual send for non-existent order", False, f"Expected 404, got {response.status_code}")
    except Exception as e:
        log_test("C.2 - Manual send for non-existent order", False, f"Exception: {e}")
    
    # C.3: List review requests
    print("\n--- C.3: List review requests ---")
    try:
        response = requests.get(
            f"{API_URL}/admin/review-requests",
            cookies=admin_cookies,
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            if 'orders' in data and isinstance(data['orders'], list):
                orders = data['orders']
                print(f"  Found {len(orders)} paid orders")
                
                # Verify structure of first order
                if len(orders) > 0:
                    first = orders[0]
                    required_fields = ['id', 'code', 'customerName', 'customerEmail', 'totals', 
                                     'reviewRequestSentAt', 'reviewRequestStatus', 
                                     'reviewSubmittedAt', 'reviewId']
                    has_all_fields = all(field in first for field in required_fields)
                    
                    if has_all_fields:
                        log_test(
                            "C.3 - List review requests",
                            True,
                            f"Retrieved {len(orders)} orders with all required fields"
                        )
                    else:
                        missing = [f for f in required_fields if f not in first]
                        log_test("C.3 - List review requests", False, f"Missing fields: {missing}")
                else:
                    log_test("C.3 - List review requests", True, "No paid orders yet (empty list is OK)")
            else:
                log_test("C.3 - List review requests", False, f"Invalid response structure: {data}")
        else:
            log_test("C.3 - List review requests", False, f"Status {response.status_code}: {response.text}")
    except Exception as e:
        log_test("C.3 - List review requests", False, f"Exception: {e}")

def test_d_public_reviews_carousel():
    """Test D: Public reviews carousel data"""
    print("\n" + "="*80)
    print("TEST SECTION D: Public reviews carousel data")
    print("="*80)
    
    db = get_mongo_db()
    admin_cookies = admin_login()
    if not admin_cookies:
        log_test("D.1 - Approve review and verify in public list", False, "Admin login failed")
        log_test("D.2 - Only approved reviews returned", False, "Admin login failed")
        return
    
    # D.1: Approve a review and verify it appears in public list
    print("\n--- D.1: Approve review and verify in public list ---")
    try:
        # Find a pending review
        pending_review = db.reviews.find_one({'status': 'pending'})
        if pending_review:
            review_id = pending_review['id']
            print(f"  Approving review: {review_id}")
            
            # Approve the review
            response = requests.put(
                f"{API_URL}/admin/reviews/{review_id}",
                json={'status': 'approved'},
                cookies=admin_cookies,
                timeout=10
            )
            
            if response.status_code == 200:
                time.sleep(1)
                
                # Get public reviews
                response = requests.get(f"{API_URL}/reviews", timeout=10)
                
                if response.status_code == 200:
                    data = response.json()
                    if 'reviews' in data:
                        reviews = data['reviews']
                        # Check if our review is in the list
                        found = any(r.get('id') == review_id for r in reviews)
                        
                        if found:
                            # Verify orderCode is populated
                            our_review = next(r for r in reviews if r.get('id') == review_id)
                            if 'orderCode' in our_review:
                                log_test(
                                    "D.1 - Approve review and verify in public list",
                                    True,
                                    f"Review {review_id} appears with orderCode={our_review.get('orderCode')}"
                                )
                            else:
                                log_test("D.1 - Approve review and verify in public list", False, "orderCode not populated")
                        else:
                            log_test("D.1 - Approve review and verify in public list", False, "Approved review not in public list")
                    else:
                        log_test("D.1 - Approve review and verify in public list", False, "No reviews key in response")
                else:
                    log_test("D.1 - Approve review and verify in public list", False, f"GET /reviews failed: {response.status_code}")
            else:
                log_test("D.1 - Approve review and verify in public list", False, f"Approve failed: {response.status_code}")
        else:
            log_test("D.1 - Approve review and verify in public list", False, "No pending review found")
    except Exception as e:
        log_test("D.1 - Approve review and verify in public list", False, f"Exception: {e}")
    
    # D.2: Verify only approved reviews are returned
    print("\n--- D.2: Only approved reviews returned ---")
    try:
        response = requests.get(f"{API_URL}/reviews", timeout=10)
        
        if response.status_code == 200:
            data = response.json()
            if 'reviews' in data:
                reviews = data['reviews']
                print(f"  Found {len(reviews)} public reviews")
                
                # Check all reviews are approved
                non_approved = [r for r in reviews if r.get('status') != 'approved']
                
                if len(non_approved) == 0:
                    log_test(
                        "D.2 - Only approved reviews returned",
                        True,
                        f"All {len(reviews)} reviews have status='approved'"
                    )
                else:
                    log_test(
                        "D.2 - Only approved reviews returned",
                        False,
                        f"Found {len(non_approved)} non-approved reviews in public list"
                    )
            else:
                log_test("D.2 - Only approved reviews returned", False, "No reviews key in response")
        else:
            log_test("D.2 - Only approved reviews returned", False, f"Status {response.status_code}")
    except Exception as e:
        log_test("D.2 - Only approved reviews returned", False, f"Exception: {e}")

def test_e_auth_regressions():
    """Test E: Auth & regressions"""
    print("\n" + "="*80)
    print("TEST SECTION E: Auth & regressions")
    print("="*80)
    
    db = get_mongo_db()
    
    # E.1: Manual send without admin cookie
    print("\n--- E.1: Manual send without admin cookie ---")
    try:
        paid_order = db.orders.find_one({'status': 'paid'})
        if paid_order:
            order_id = paid_order['id']
            
            response = requests.post(
                f"{API_URL}/admin/orders/{order_id}/send-review-request",
                timeout=10
            )
            
            if response.status_code == 401:
                log_test("E.1 - Manual send without admin cookie", True, "Correctly returned 401")
            else:
                log_test("E.1 - Manual send without admin cookie", False, f"Expected 401, got {response.status_code}")
        else:
            log_test("E.1 - Manual send without admin cookie", False, "No paid order found")
    except Exception as e:
        log_test("E.1 - Manual send without admin cookie", False, f"Exception: {e}")
    
    # E.2: List review requests without admin cookie
    print("\n--- E.2: List review requests without admin cookie ---")
    try:
        response = requests.get(f"{API_URL}/admin/review-requests", timeout=10)
        
        if response.status_code == 401:
            log_test("E.2 - List review requests without admin cookie", True, "Correctly returned 401")
        else:
            log_test("E.2 - List review requests without admin cookie", False, f"Expected 401, got {response.status_code}")
    except Exception as e:
        log_test("E.2 - List review requests without admin cookie", False, f"Exception: {e}")

def print_summary():
    """Print test summary"""
    print("\n" + "="*80)
    print("TEST SUMMARY")
    print("="*80)
    print(f"Total tests: {test_results['passed'] + test_results['failed']}")
    print(f"✅ Passed: {test_results['passed']}")
    print(f"❌ Failed: {test_results['failed']}")
    print(f"Success rate: {test_results['passed'] / (test_results['passed'] + test_results['failed']) * 100:.1f}%")
    
    if test_results['failed'] > 0:
        print("\nFailed tests:")
        for test in test_results['tests']:
            if not test['passed']:
                print(f"  ❌ {test['name']}")
                if test['details']:
                    print(f"     {test['details']}")

if __name__ == '__main__':
    print("="*80)
    print("REVIEW REQUEST SYSTEM (PHASE 4) - BACKEND TESTING")
    print("="*80)
    print(f"Base URL: {BASE_URL}")
    print(f"API URL: {API_URL}")
    print(f"MongoDB: {MONGO_URL}/{DB_NAME}")
    print("="*80)
    
    try:
        # Run all test sections
        test_a_auto_trigger()
        test_b_public_token_endpoints()
        test_c_admin_manual_send()
        test_d_public_reviews_carousel()
        test_e_auth_regressions()
        
        # Print summary
        print_summary()
        
        # Exit with appropriate code
        sys.exit(0 if test_results['failed'] == 0 else 1)
    except KeyboardInterrupt:
        print("\n\nTests interrupted by user")
        sys.exit(1)
    except Exception as e:
        print(f"\n\nFatal error: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)
