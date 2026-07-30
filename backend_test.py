#!/usr/bin/env python3
"""
Backend API Testing for Nomadz Gear Phase 3 - Admin Custom Mockup Endpoints
Tests 4 new admin endpoints:
- POST /api/admin/custom-mockups/:id/reject
- POST /api/admin/custom-mockups/:id/convert-to-order
- POST /api/admin/reset-table
- PUT /api/admin/custom-mockups/:id (extended fields)
"""

import requests
import json
import sys
from datetime import datetime

# Configuration
BASE_URL = "https://gear-studio-3.preview.emergentagent.com/api"
ADMIN_USERNAME = "nomadzgear"
ADMIN_PASSWORD = "Miray2026!"

# Test results tracking
tests_passed = 0
tests_failed = 0
test_results = []

def log_test(name, passed, details=""):
    """Log test result"""
    global tests_passed, tests_failed
    if passed:
        tests_passed += 1
        status = "✅ PASS"
    else:
        tests_failed += 1
        status = "❌ FAIL"
    
    result = f"{status} - {name}"
    if details:
        result += f"\n    {details}"
    print(result)
    test_results.append({"name": name, "passed": passed, "details": details})

def admin_login():
    """Login as admin and return session cookie"""
    try:
        response = requests.post(
            f"{BASE_URL}/admin/login",
            json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD},
            timeout=10
        )
        if response.status_code == 200:
            cookies = response.cookies.get_dict()
            admin_cookie = cookies.get('nz_admin_session')
            if admin_cookie:
                print(f"✅ Admin login successful")
                return admin_cookie
            else:
                print(f"❌ Admin login failed: No cookie returned")
                return None
        else:
            print(f"❌ Admin login failed: {response.status_code} - {response.text}")
            return None
    except Exception as e:
        print(f"❌ Admin login error: {str(e)}")
        return None

def create_test_mockup(admin_cookie=None):
    """Create a test custom mockup via public endpoint"""
    try:
        # Use a simple base64 PNG data URL
        test_image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
        
        payload = {
            "name": f"Test Customer {datetime.now().timestamp()}",
            "email": f"test{int(datetime.now().timestamp())}@nomadzgear.com",
            "phone": "555-0100",
            "imageDataUrl": test_image,
            "productId": "tote",
            "colorId": "white",
            "quantity": 2,
            "note": "Test mockup for Phase 3 testing"
        }
        
        response = requests.post(
            f"{BASE_URL}/custom-mockups",
            json=payload,
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            mockup_id = data.get('id')
            print(f"✅ Created test mockup: {mockup_id}")
            return mockup_id
        else:
            print(f"❌ Failed to create test mockup: {response.status_code} - {response.text}")
            return None
    except Exception as e:
        print(f"❌ Error creating test mockup: {str(e)}")
        return None

def get_mockups_list(admin_cookie):
    """Get list of custom mockups"""
    try:
        response = requests.get(
            f"{BASE_URL}/admin/custom-mockups",
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        if response.status_code == 200:
            return response.json().get('mockups', [])
        return []
    except Exception as e:
        print(f"❌ Error getting mockups list: {str(e)}")
        return []

def create_test_quote(admin_cookie):
    """Create a test quote"""
    try:
        payload = {
            "customerName": "Test Quote Customer",
            "customerEmail": f"quotecust{int(datetime.now().timestamp())}@test.com",
            "customerPhone": "555-0200",
            "items": [{"name": "Test Item", "qty": 1, "price": 10}],
            "totals": {"subtotal": 10, "total": 10},
            "sendNow": False
        }
        
        response = requests.post(
            f"{BASE_URL}/admin/quotes",
            json=payload,
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            return data.get('quoteId'), data.get('quoteCode')
        return None, None
    except Exception as e:
        print(f"❌ Error creating test quote: {str(e)}")
        return None, None

# ============================================================================
# TEST SUITE A: POST /api/admin/custom-mockups/:id/reject
# ============================================================================
def test_reject_endpoint():
    print("\n" + "="*80)
    print("TEST SUITE A: POST /api/admin/custom-mockups/:id/reject")
    print("="*80)
    
    admin_cookie = admin_login()
    if not admin_cookie:
        log_test("A.0 - Admin login", False, "Failed to login as admin")
        return
    
    # Test A.1: Without admin cookie → 401
    print("\n--- Test A.1: Reject without admin cookie ---")
    try:
        response = requests.post(
            f"{BASE_URL}/admin/custom-mockups/fake-id/reject",
            json={"reason": "test"},
            timeout=10
        )
        passed = response.status_code == 401
        log_test("A.1 - Reject without admin cookie returns 401", passed, 
                f"Expected 401, got {response.status_code}")
    except Exception as e:
        log_test("A.1 - Reject without admin cookie returns 401", False, str(e))
    
    # Test A.2: Create mockup and reject it
    print("\n--- Test A.2: Create mockup and reject ---")
    mockup_id = create_test_mockup(admin_cookie)
    if mockup_id:
        try:
            response = requests.post(
                f"{BASE_URL}/admin/custom-mockups/{mockup_id}/reject",
                json={"reason": "duplicate submission"},
                cookies={"nz_admin_session": admin_cookie},
                timeout=10
            )
            
            if response.status_code == 200:
                data = response.json()
                if data.get('ok'):
                    log_test("A.2 - Reject mockup returns 200 with ok:true", True)
                    
                    # Verify in database
                    mockups = get_mockups_list(admin_cookie)
                    rejected_mockup = next((m for m in mockups if m['id'] == mockup_id), None)
                    
                    if rejected_mockup:
                        checks = []
                        checks.append(rejected_mockup.get('status') == 'rejected')
                        checks.append(rejected_mockup.get('archived') == True)
                        checks.append(rejected_mockup.get('rejectReason') == 'duplicate submission')
                        checks.append('rejectedAt' in rejected_mockup)
                        
                        if all(checks):
                            log_test("A.3 - Rejected mockup has correct fields in DB", True,
                                   f"status={rejected_mockup.get('status')}, archived={rejected_mockup.get('archived')}, rejectReason={rejected_mockup.get('rejectReason')}")
                        else:
                            log_test("A.3 - Rejected mockup has correct fields in DB", False,
                                   f"Missing fields: status={rejected_mockup.get('status')}, archived={rejected_mockup.get('archived')}, rejectReason={rejected_mockup.get('rejectReason')}")
                    else:
                        log_test("A.3 - Rejected mockup has correct fields in DB", False, "Mockup not found in list")
                else:
                    log_test("A.2 - Reject mockup returns 200 with ok:true", False, f"ok is {data.get('ok')}")
            else:
                log_test("A.2 - Reject mockup returns 200 with ok:true", False, 
                        f"Expected 200, got {response.status_code}: {response.text}")
        except Exception as e:
            log_test("A.2 - Reject mockup returns 200 with ok:true", False, str(e))
    else:
        log_test("A.2 - Reject mockup returns 200 with ok:true", False, "Failed to create test mockup")

# ============================================================================
# TEST SUITE B: POST /api/admin/custom-mockups/:id/convert-to-order
# ============================================================================
def test_convert_to_order_endpoint():
    print("\n" + "="*80)
    print("TEST SUITE B: POST /api/admin/custom-mockups/:id/convert-to-order")
    print("="*80)
    
    admin_cookie = admin_login()
    if not admin_cookie:
        log_test("B.0 - Admin login", False, "Failed to login as admin")
        return
    
    # Test B.1: Without admin cookie → 401
    print("\n--- Test B.1: Convert without admin cookie ---")
    try:
        response = requests.post(
            f"{BASE_URL}/admin/custom-mockups/fake-id/convert-to-order",
            json={"quantity": 1, "unitPrice": 10, "method": "pickup", "paymentStatus": "unpaid"},
            timeout=10
        )
        passed = response.status_code == 401
        log_test("B.1 - Convert without admin cookie returns 401", passed,
                f"Expected 401, got {response.status_code}")
    except Exception as e:
        log_test("B.1 - Convert without admin cookie returns 401", False, str(e))
    
    # Test B.2: Non-existent id → 404
    print("\n--- Test B.2: Convert non-existent mockup ---")
    try:
        response = requests.post(
            f"{BASE_URL}/admin/custom-mockups/fake-nonexistent-id-12345/convert-to-order",
            json={"quantity": 1, "unitPrice": 10, "method": "pickup", "paymentStatus": "unpaid"},
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        passed = response.status_code == 404
        log_test("B.2 - Convert non-existent mockup returns 404", passed,
                f"Expected 404, got {response.status_code}")
    except Exception as e:
        log_test("B.2 - Convert non-existent mockup returns 404", False, str(e))
    
    # Test B.3: Create mockup and convert to order
    print("\n--- Test B.3: Create mockup and convert to order ---")
    mockup_id = create_test_mockup(admin_cookie)
    if mockup_id:
        try:
            response = requests.post(
                f"{BASE_URL}/admin/custom-mockups/{mockup_id}/convert-to-order",
                json={"quantity": 3, "unitPrice": 25, "method": "pickup", "paymentStatus": "unpaid"},
                cookies={"nz_admin_session": admin_cookie},
                timeout=10
            )
            
            if response.status_code == 200:
                data = response.json()
                checks = []
                checks.append(data.get('ok') == True)
                checks.append('orderId' in data)
                checks.append('orderCode' in data)
                checks.append(data.get('orderCode', '').startswith('NZ-CM-'))
                
                if all(checks):
                    order_id = data.get('orderId')
                    order_code = data.get('orderCode')
                    log_test("B.3 - Convert mockup returns 200 with ok:true, orderId, orderCode (NZ-CM-*)", True,
                           f"orderCode={order_code}")
                    
                    # Test B.4: Verify mockup status changed
                    mockups = get_mockups_list(admin_cookie)
                    converted_mockup = next((m for m in mockups if m['id'] == mockup_id), None)
                    
                    if converted_mockup:
                        mockup_checks = []
                        mockup_checks.append(converted_mockup.get('status') == 'converted')
                        mockup_checks.append('convertedOrderId' in converted_mockup)
                        mockup_checks.append('convertedOrderCode' in converted_mockup)
                        
                        if all(mockup_checks):
                            log_test("B.4 - Mockup status changed to 'converted' with orderId/orderCode", True,
                                   f"status={converted_mockup.get('status')}, convertedOrderCode={converted_mockup.get('convertedOrderCode')}")
                        else:
                            log_test("B.4 - Mockup status changed to 'converted' with orderId/orderCode", False,
                                   f"Missing fields in mockup: {converted_mockup}")
                    else:
                        log_test("B.4 - Mockup status changed to 'converted' with orderId/orderCode", False,
                               "Mockup not found in list")
                    
                    # Test B.5: Idempotency - convert same mockup again
                    print("\n--- Test B.5: Idempotency - convert same mockup again ---")
                    try:
                        response2 = requests.post(
                            f"{BASE_URL}/admin/custom-mockups/{mockup_id}/convert-to-order",
                            json={"quantity": 3, "unitPrice": 25, "method": "pickup", "paymentStatus": "unpaid"},
                            cookies={"nz_admin_session": admin_cookie},
                            timeout=10
                        )
                        
                        if response2.status_code == 200:
                            data2 = response2.json()
                            idempotent_checks = []
                            idempotent_checks.append(data2.get('alreadyConverted') == True)
                            idempotent_checks.append(data2.get('orderCode') == order_code)
                            
                            if all(idempotent_checks):
                                log_test("B.5 - Idempotency: returns alreadyConverted:true with same orderCode", True,
                                       f"alreadyConverted={data2.get('alreadyConverted')}, orderCode={data2.get('orderCode')}")
                            else:
                                log_test("B.5 - Idempotency: returns alreadyConverted:true with same orderCode", False,
                                       f"Expected alreadyConverted:true and same orderCode, got: {data2}")
                        else:
                            log_test("B.5 - Idempotency: returns alreadyConverted:true with same orderCode", False,
                                   f"Expected 200, got {response2.status_code}")
                    except Exception as e:
                        log_test("B.5 - Idempotency: returns alreadyConverted:true with same orderCode", False, str(e))
                else:
                    log_test("B.3 - Convert mockup returns 200 with ok:true, orderId, orderCode (NZ-CM-*)", False,
                           f"Missing fields in response: {data}")
            else:
                log_test("B.3 - Convert mockup returns 200 with ok:true, orderId, orderCode (NZ-CM-*)", False,
                        f"Expected 200, got {response.status_code}: {response.text}")
        except Exception as e:
            log_test("B.3 - Convert mockup returns 200 with ok:true, orderId, orderCode (NZ-CM-*)", False, str(e))
    else:
        log_test("B.3 - Convert mockup returns 200 with ok:true, orderId, orderCode (NZ-CM-*)", False,
               "Failed to create test mockup")

# ============================================================================
# TEST SUITE C: POST /api/admin/reset-table
# ============================================================================
def test_reset_table_endpoint():
    print("\n" + "="*80)
    print("TEST SUITE C: POST /api/admin/reset-table")
    print("="*80)
    
    admin_cookie = admin_login()
    if not admin_cookie:
        log_test("C.0 - Admin login", False, "Failed to login as admin")
        return
    
    # Test C.1: Without admin cookie → 401
    print("\n--- Test C.1: Reset table without admin cookie ---")
    try:
        response = requests.post(
            f"{BASE_URL}/admin/reset-table",
            json={"collection": "custom_mockups", "mode": "all"},
            timeout=10
        )
        passed = response.status_code == 401
        log_test("C.1 - Reset table without admin cookie returns 401", passed,
                f"Expected 401, got {response.status_code}")
    except Exception as e:
        log_test("C.1 - Reset table without admin cookie returns 401", False, str(e))
    
    # Test C.2: Unsupported collection → 400
    print("\n--- Test C.2: Reset table with unsupported collection ---")
    try:
        response = requests.post(
            f"{BASE_URL}/admin/reset-table",
            json={"collection": "garbage", "mode": "all"},
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        passed = response.status_code == 400
        log_test("C.2 - Reset table with unsupported collection returns 400", passed,
                f"Expected 400, got {response.status_code}")
    except Exception as e:
        log_test("C.2 - Reset table with unsupported collection returns 400", False, str(e))
    
    # Test C.3: Create mockups and delete all
    print("\n--- Test C.3: Create mockups and delete all ---")
    # Create 3 test mockups
    mockup_ids = []
    for i in range(3):
        mockup_id = create_test_mockup(admin_cookie)
        if mockup_id:
            mockup_ids.append(mockup_id)
    
    if len(mockup_ids) >= 3:
        try:
            response = requests.post(
                f"{BASE_URL}/admin/reset-table",
                json={"collection": "custom_mockups", "mode": "all"},
                cookies={"nz_admin_session": admin_cookie},
                timeout=10
            )
            
            if response.status_code == 200:
                data = response.json()
                deleted_count = data.get('deleted', 0)
                
                if deleted_count >= 3:
                    log_test("C.3 - Reset table mode=all deletes mockups", True,
                           f"Deleted {deleted_count} mockups (expected >= 3)")
                    
                    # Verify list is empty or mockups are gone
                    mockups = get_mockups_list(admin_cookie)
                    remaining = [m for m in mockups if m['id'] in mockup_ids]
                    
                    if len(remaining) == 0:
                        log_test("C.3.1 - Verify mockups deleted from list", True,
                               "All test mockups removed from list")
                    else:
                        log_test("C.3.1 - Verify mockups deleted from list", False,
                               f"Found {len(remaining)} mockups still in list")
                else:
                    log_test("C.3 - Reset table mode=all deletes mockups", False,
                           f"Expected >= 3 deleted, got {deleted_count}")
            else:
                log_test("C.3 - Reset table mode=all deletes mockups", False,
                        f"Expected 200, got {response.status_code}: {response.text}")
        except Exception as e:
            log_test("C.3 - Reset table mode=all deletes mockups", False, str(e))
    else:
        log_test("C.3 - Reset table mode=all deletes mockups", False,
               f"Failed to create 3 test mockups (only created {len(mockup_ids)})")
    
    # Test C.4: mode=before without before timestamp → 400
    print("\n--- Test C.4: Reset table mode=before without timestamp ---")
    try:
        response = requests.post(
            f"{BASE_URL}/admin/reset-table",
            json={"collection": "quotes", "mode": "before"},
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        passed = response.status_code == 400
        log_test("C.4 - Reset table mode=before without timestamp returns 400", passed,
                f"Expected 400, got {response.status_code}")
    except Exception as e:
        log_test("C.4 - Reset table mode=before without timestamp returns 400", False, str(e))
    
    # Test C.5: Create quotes and delete with mode=before
    print("\n--- Test C.5: Create quotes and delete with mode=before ---")
    quote_ids = []
    for i in range(2):
        quote_id, quote_code = create_test_quote(admin_cookie)
        if quote_id:
            quote_ids.append(quote_id)
    
    if len(quote_ids) >= 2:
        try:
            # Use current timestamp (all quotes created before now)
            before_timestamp = datetime.utcnow().isoformat() + "Z"
            
            response = requests.post(
                f"{BASE_URL}/admin/reset-table",
                json={"collection": "quotes", "mode": "before", "before": before_timestamp},
                cookies={"nz_admin_session": admin_cookie},
                timeout=10
            )
            
            if response.status_code == 200:
                data = response.json()
                deleted_count = data.get('deleted', 0)
                
                if deleted_count >= 2:
                    log_test("C.5 - Reset table mode=before deletes quotes created before timestamp", True,
                           f"Deleted {deleted_count} quotes (expected >= 2)")
                else:
                    log_test("C.5 - Reset table mode=before deletes quotes created before timestamp", False,
                           f"Expected >= 2 deleted, got {deleted_count}")
            else:
                log_test("C.5 - Reset table mode=before deletes quotes created before timestamp", False,
                        f"Expected 200, got {response.status_code}: {response.text}")
        except Exception as e:
            log_test("C.5 - Reset table mode=before deletes quotes created before timestamp", False, str(e))
    else:
        log_test("C.5 - Reset table mode=before deletes quotes created before timestamp", False,
               f"Failed to create 2 test quotes (only created {len(quote_ids)})")

# ============================================================================
# TEST SUITE D: PUT /api/admin/custom-mockups/:id - Extended fields
# ============================================================================
def test_put_extended_fields():
    print("\n" + "="*80)
    print("TEST SUITE D: PUT /api/admin/custom-mockups/:id - Extended fields")
    print("="*80)
    
    admin_cookie = admin_login()
    if not admin_cookie:
        log_test("D.0 - Admin login", False, "Failed to login as admin")
        return
    
    # Test D.1: Create mockup and update with extended fields
    print("\n--- Test D.1: Update mockup with linkedQuoteId/linkedQuoteCode/status/archived ---")
    mockup_id = create_test_mockup(admin_cookie)
    
    if mockup_id:
        try:
            response = requests.put(
                f"{BASE_URL}/admin/custom-mockups/{mockup_id}",
                json={
                    "linkedQuoteId": "quote-abc-123",
                    "linkedQuoteCode": "NZ-Q-TEST",
                    "status": "quote_sent",
                    "archived": False
                },
                cookies={"nz_admin_session": admin_cookie},
                timeout=10
            )
            
            if response.status_code == 200:
                data = response.json()
                if data.get('ok'):
                    log_test("D.1 - PUT mockup with extended fields returns 200 with ok:true", True)
                    
                    # Verify in database
                    mockups = get_mockups_list(admin_cookie)
                    updated_mockup = next((m for m in mockups if m['id'] == mockup_id), None)
                    
                    if updated_mockup:
                        checks = []
                        checks.append(updated_mockup.get('linkedQuoteId') == 'quote-abc-123')
                        checks.append(updated_mockup.get('linkedQuoteCode') == 'NZ-Q-TEST')
                        checks.append(updated_mockup.get('status') == 'quote_sent')
                        checks.append(updated_mockup.get('archived') == False)
                        
                        if all(checks):
                            log_test("D.2 - Mockup has correct extended fields in DB", True,
                                   f"linkedQuoteId={updated_mockup.get('linkedQuoteId')}, linkedQuoteCode={updated_mockup.get('linkedQuoteCode')}, status={updated_mockup.get('status')}, archived={updated_mockup.get('archived')}")
                        else:
                            log_test("D.2 - Mockup has correct extended fields in DB", False,
                                   f"Field mismatch: {updated_mockup}")
                    else:
                        log_test("D.2 - Mockup has correct extended fields in DB", False,
                               "Mockup not found in list")
                else:
                    log_test("D.1 - PUT mockup with extended fields returns 200 with ok:true", False,
                           f"ok is {data.get('ok')}")
            else:
                log_test("D.1 - PUT mockup with extended fields returns 200 with ok:true", False,
                        f"Expected 200, got {response.status_code}: {response.text}")
        except Exception as e:
            log_test("D.1 - PUT mockup with extended fields returns 200 with ok:true", False, str(e))
    else:
        log_test("D.1 - PUT mockup with extended fields returns 200 with ok:true", False,
               "Failed to create test mockup")

# ============================================================================
# TEST SUITE E: REGRESSION SPOT-CHECK
# ============================================================================
def test_regression():
    print("\n" + "="*80)
    print("TEST SUITE E: REGRESSION SPOT-CHECK")
    print("="*80)
    
    # Test E.1: GET /api/products
    print("\n--- Test E.1: GET /api/products ---")
    try:
        response = requests.get(f"{BASE_URL}/products", timeout=10)
        if response.status_code == 200:
            data = response.json()
            products = data.get('products', {})
            checks = []
            checks.append('tshirt' in products)
            checks.append('tote' in products)
            checks.append('wallet' in products)
            
            if all(checks):
                log_test("E.1 - GET /api/products returns T-Shirt/Tote/Wallet catalog", True,
                       f"Products: {list(products.keys())}")
            else:
                log_test("E.1 - GET /api/products returns T-Shirt/Tote/Wallet catalog", False,
                       f"Missing products: {products}")
        else:
            log_test("E.1 - GET /api/products returns T-Shirt/Tote/Wallet catalog", False,
                   f"Expected 200, got {response.status_code}")
    except Exception as e:
        log_test("E.1 - GET /api/products returns T-Shirt/Tote/Wallet catalog", False, str(e))
    
    # Test E.2: POST /api/quote - Tote with 2 locations
    print("\n--- Test E.2: POST /api/quote - Tote with 2 locations ---")
    try:
        response = requests.post(
            f"{BASE_URL}/quote",
            json={
                "productId": "tote",
                "quantity": 1,
                "locations": 2,
                "printSizeId": "medium"
            },
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            total = data.get('total', 0)
            # Tote base $13 + $3 for second design = $16
            expected = 16.0
            
            if abs(total - expected) < 0.1:
                log_test("E.2 - POST /api/quote Tote 2 locations includes +$3 for second design", True,
                       f"total=${total} (expected ${expected})")
            else:
                log_test("E.2 - POST /api/quote Tote 2 locations includes +$3 for second design", False,
                       f"total=${total} (expected ${expected})")
        else:
            log_test("E.2 - POST /api/quote Tote 2 locations includes +$3 for second design", False,
                   f"Expected 200, got {response.status_code}")
    except Exception as e:
        log_test("E.2 - POST /api/quote Tote 2 locations includes +$3 for second design", False, str(e))
    
    # Test E.3: POST /api/quote - Wallet with 2 locations
    print("\n--- Test E.3: POST /api/quote - Wallet with 2 locations ---")
    try:
        response = requests.post(
            f"{BASE_URL}/quote",
            json={
                "productId": "wallet",
                "quantity": 1,
                "locations": 2,
                "printSizeId": "medium"
            },
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            total = data.get('total', 0)
            # Wallet base $12 + $3 for back design = $15 (wallet now has extraLocationFee=3)
            expected = 15.0
            
            if abs(total - expected) < 0.1:
                log_test("E.3 - POST /api/quote Wallet 2 locations total is $15 (base $12 + $3 back)", True,
                       f"total=${total} (expected ${expected})")
            else:
                log_test("E.3 - POST /api/quote Wallet 2 locations total is $15 (base $12 + $3 back)", False,
                       f"total=${total} (expected ${expected})")
        else:
            log_test("E.3 - POST /api/quote Wallet 2 locations total is $15 (base $12 + $3 back)", False,
                   f"Expected 200, got {response.status_code}")
    except Exception as e:
        log_test("E.3 - POST /api/quote Wallet 2 locations total is $15 (base $12 + $3 back)", False, str(e))

# ============================================================================
# MAIN TEST RUNNER
# ============================================================================
def main():
    print("\n" + "="*80)
    print("NOMADZ GEAR PHASE 3 - BACKEND API TESTING")
    print("Testing 4 new admin endpoints for custom mockup management")
    print("="*80)
    
    # Run all test suites
    test_reject_endpoint()
    test_convert_to_order_endpoint()
    test_reset_table_endpoint()
    test_put_extended_fields()
    test_regression()
    
    # Print summary
    print("\n" + "="*80)
    print("TEST SUMMARY")
    print("="*80)
    print(f"Total tests: {tests_passed + tests_failed}")
    print(f"✅ Passed: {tests_passed}")
    print(f"❌ Failed: {tests_failed}")
    print(f"Success rate: {(tests_passed / (tests_passed + tests_failed) * 100):.1f}%")
    print("="*80)
    
    # Exit with appropriate code
    sys.exit(0 if tests_failed == 0 else 1)

if __name__ == "__main__":
    main()
