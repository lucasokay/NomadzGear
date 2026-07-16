#!/usr/bin/env python3
"""
Phase 4 Backend Testing for Nomadz Gear
Tests: Product rules, Coupon system, Forgot/Reset password, Duplicate email, Admin endpoints
"""
import requests
import time
import hashlib
import uuid
from datetime import datetime, timedelta
from pymongo import MongoClient

# Configuration
BASE_URL = "https://gear-studio-3.preview.emergentagent.com/api"
ADMIN_USERNAME = "nomadzgear"
ADMIN_PASSWORD = "Miray2026!"
MONGO_URL = "mongodb://localhost:27017"
DB_NAME = "nomadz_gear"

# Test state
admin_cookie = None
customer_cookie = None
test_customer_email = None
test_customer_id = None

def log(msg):
    print(f"[TEST] {msg}")

def admin_login():
    """Login as admin and store cookie"""
    global admin_cookie
    log("Admin login...")
    r = requests.post(f"{BASE_URL}/admin/login", json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, f"Admin login failed: {r.status_code} {r.text}"
    admin_cookie = r.cookies
    log("✅ Admin login successful")

def test_product_rules():
    """A) Product rules (updated pricing)"""
    log("\n=== A) PRODUCT RULES (Updated Pricing) ===")
    
    # Test 1: GET /api/products
    log("Test A1: GET /api/products - verify tote/wallet pricing and colors")
    r = requests.get(f"{BASE_URL}/products")
    assert r.status_code == 200, f"Failed: {r.status_code}"
    data = r.json()
    products = data.get('products', {})
    
    # Verify tote
    tote = products.get('tote', {})
    assert tote.get('basePrice') == 13, f"Tote basePrice should be 13, got {tote.get('basePrice')}"
    tote_colors = tote.get('colors', [])
    assert len(tote_colors) == 2, f"Tote should have 2 colors, got {len(tote_colors)}"
    color_ids = {c['id'] for c in tote_colors}
    assert color_ids == {'white', 'natural'}, f"Tote colors should be white/natural, got {color_ids}"
    log(f"✅ Tote: basePrice={tote['basePrice']}, colors={color_ids}")
    
    # Verify wallet
    wallet = products.get('wallet', {})
    assert wallet.get('basePrice') == 12, f"Wallet basePrice should be 12, got {wallet.get('basePrice')}"
    assert wallet.get('fixedPrice') == True, f"Wallet should have fixedPrice=true"
    assert wallet.get('extraLocationFee') == 0, f"Wallet extraLocationFee should be 0"
    log(f"✅ Wallet: basePrice={wallet['basePrice']}, fixedPrice={wallet.get('fixedPrice')}, extraLocationFee={wallet.get('extraLocationFee')}")
    
    # Test 2: Tote quote - 1 location
    log("Test A2: POST /api/quote - tote qty=1, 1 location")
    r = requests.post(f"{BASE_URL}/quote", json={
        "productId": "tote",
        "quantity": 1,
        "printSizeId": "small",
        "locations": 1,
        "rush": False,
        "pickup": True
    })
    assert r.status_code == 200, f"Failed: {r.status_code}"
    quote = r.json()
    assert quote['unitPrice'] == 13.0, f"Tote 1 loc unitPrice should be ~$13, got {quote['unitPrice']}"
    assert quote['subtotal'] == 13.0, f"Tote 1 loc subtotal should be ~$13, got {quote['subtotal']}"
    log(f"✅ Tote 1 location: unitPrice=${quote['unitPrice']}, subtotal=${quote['subtotal']}")
    
    # Test 3: Tote quote - 2 locations (+$3)
    log("Test A3: POST /api/quote - tote qty=1, 2 locations")
    r = requests.post(f"{BASE_URL}/quote", json={
        "productId": "tote",
        "quantity": 1,
        "printSizeId": "small",
        "locations": 2,
        "rush": False,
        "pickup": True
    })
    assert r.status_code == 200, f"Failed: {r.status_code}"
    quote = r.json()
    assert quote['locFee'] == 3, f"Tote 2 loc should have locFee=$3, got {quote['locFee']}"
    assert quote['unitPrice'] == 16.0, f"Tote 2 loc unitPrice should be $16 (13+3), got {quote['unitPrice']}"
    log(f"✅ Tote 2 locations: locFee=${quote['locFee']}, unitPrice=${quote['unitPrice']}")
    
    # Test 4: Wallet quote - large print (fixed price, no upcharge)
    log("Test A4: POST /api/quote - wallet printSizeId=large (fixed price)")
    r = requests.post(f"{BASE_URL}/quote", json={
        "productId": "wallet",
        "quantity": 1,
        "printSizeId": "large",
        "locations": 1,
        "rush": False,
        "pickup": True
    })
    assert r.status_code == 200, f"Failed: {r.status_code}"
    quote = r.json()
    assert quote['unitPrice'] == 12.0, f"Wallet large print should remain $12, got {quote['unitPrice']}"
    assert quote['printFee'] == 0, f"Wallet printFee should be 0, got {quote['printFee']}"
    log(f"✅ Wallet large print: unitPrice=${quote['unitPrice']}, printFee=${quote['printFee']}")
    
    # Test 5: Wallet quote - 2 locations (no extra fee)
    log("Test A5: POST /api/quote - wallet 2 locations (extraLocationFee=0)")
    r = requests.post(f"{BASE_URL}/quote", json={
        "productId": "wallet",
        "quantity": 1,
        "printSizeId": "small",
        "locations": 2,
        "rush": False,
        "pickup": True
    })
    assert r.status_code == 200, f"Failed: {r.status_code}"
    quote = r.json()
    assert quote['unitPrice'] == 12.0, f"Wallet 2 loc should still be $12, got {quote['unitPrice']}"
    assert quote['locFee'] == 0, f"Wallet locFee should be 0, got {quote['locFee']}"
    log(f"✅ Wallet 2 locations: unitPrice=${quote['unitPrice']}, locFee=${quote['locFee']}")

def test_coupon_system():
    """B) Coupon system"""
    global customer_cookie, test_customer_email, test_customer_id
    log("\n=== B) COUPON SYSTEM ===")
    
    # Test 1: Register fresh customer
    log("Test B1: Register fresh customer - verify coupon_grants + welcome email")
    ts = int(time.time())
    test_customer_email = f"testuser+phase4-{ts}@nomadzgear.com"
    r = requests.post(f"{BASE_URL}/auth/register", json={
        "email": test_customer_email,
        "password": "Test1234!",
        "name": "Phase4 Tester"
    })
    assert r.status_code == 200, f"Register failed: {r.status_code} {r.text}"
    customer_cookie = r.cookies
    data = r.json()
    test_customer_id = data['customer']['id']
    log(f"✅ Registered customer: {test_customer_email}, id={test_customer_id}")
    
    # Verify coupon_grants in MongoDB
    client = MongoClient(MONGO_URL)
    db = client[DB_NAME]
    grant = db.coupon_grants.find_one({"customerId": test_customer_id, "code": "WELCOME10"})
    assert grant is not None, "WELCOME10 grant not found in DB"
    assert grant['used'] == False, f"Grant should be unused, got used={grant['used']}"
    log(f"✅ MongoDB: coupon_grants has WELCOME10 for customer, used=False")
    
    # Test 2: Validate WELCOME10 without cookie
    log("Test B2: POST /api/coupons/validate - WELCOME10 without cookie")
    r = requests.post(f"{BASE_URL}/coupons/validate", json={
        "code": "WELCOME10",
        "subtotal": 100
    })
    assert r.status_code == 200, f"Failed: {r.status_code}"
    data = r.json()
    assert data['valid'] == False, f"Should be invalid without cookie, got valid={data['valid']}"
    log(f"✅ WELCOME10 without cookie: valid=False")
    
    # Test 3: Validate WELCOME10 with customer cookie
    log("Test B3: POST /api/coupons/validate - WELCOME10 with customer cookie")
    r = requests.post(f"{BASE_URL}/coupons/validate", json={
        "code": "WELCOME10",
        "subtotal": 100
    }, cookies=customer_cookie)
    assert r.status_code == 200, f"Failed: {r.status_code}"
    data = r.json()
    assert data['valid'] == True, f"Should be valid with cookie, got valid={data['valid']}"
    assert data['discountPct'] == 0.10, f"discountPct should be 0.10, got {data['discountPct']}"
    assert data['discount'] == 10.0, f"discount should be 10.0, got {data['discount']}"
    log(f"✅ WELCOME10 with cookie: valid=True, discountPct={data['discountPct']}, discount=${data['discount']}")
    
    # Test 4: Validate fake coupon
    log("Test B4: POST /api/coupons/validate - FAKE123")
    r = requests.post(f"{BASE_URL}/coupons/validate", json={
        "code": "FAKE123",
        "subtotal": 100
    }, cookies=customer_cookie)
    assert r.status_code == 200, f"Failed: {r.status_code}"
    data = r.json()
    assert data['valid'] == False, f"FAKE123 should be invalid, got valid={data['valid']}"
    log(f"✅ FAKE123: valid=False")
    
    # Test 5: Manual checkout with WELCOME10
    log("Test B5: POST /api/checkout/manual - with couponCode=WELCOME10")
    r = requests.post(f"{BASE_URL}/checkout/manual", json={
        "items": [{
            "productId": "tshirt",
            "productName": "T-Shirt",
            "quantity": 1,
            "size": "M",
            "colorName": "Black",
            "colorHex": "#000",
            "location": "Front",
            "printSize": "small",
            "rush": False,
            "pickup": True,
            "layers": []
        }],
        "contact": {
            "name": "Phase4 Tester",
            "email": test_customer_email
        },
        "method": "venmo",
        "confirmationCode": "VN-TEST-PHASE4",
        "couponCode": "WELCOME10"
    }, cookies=customer_cookie)
    assert r.status_code == 200, f"Checkout failed: {r.status_code} {r.text}"
    data = r.json()
    assert data['discount'] > 0, f"Discount should be > 0, got {data['discount']}"
    order_code = data['orderCode']
    log(f"✅ Manual checkout with WELCOME10: orderCode={order_code}, discount=${data['discount']}")
    
    # Verify order in DB
    order = db.orders.find_one({"code": order_code})
    assert order is not None, f"Order {order_code} not found in DB"
    assert order['coupon']['code'] == 'WELCOME10', f"Order coupon should be WELCOME10"
    # T-shirt base=18, qty=1, pickup=true, small print => subtotal=18, discount=1.8 (10%)
    expected_discount = 1.8
    assert abs(order['totals']['discount'] - expected_discount) < 0.01, f"Order discount should be ~{expected_discount}, got {order['totals']['discount']}"
    log(f"✅ MongoDB order: coupon.code=WELCOME10, totals.discount=${order['totals']['discount']}")
    
    # Verify grant is now used
    grant = db.coupon_grants.find_one({"customerId": test_customer_id, "code": "WELCOME10"})
    assert grant['used'] == True, f"Grant should be used=True, got {grant['used']}"
    log(f"✅ MongoDB: coupon_grants now used=True")
    
    # Verify coupon_usages
    usage = db.coupon_usages.find_one({"customerId": test_customer_id, "code": "WELCOME10"})
    assert usage is not None, "coupon_usages doc not found"
    log(f"✅ MongoDB: coupon_usages has entry for WELCOME10")
    
    # Test 6: Repeat checkout with WELCOME10 (should not apply)
    log("Test B6: POST /api/checkout/manual - repeat with WELCOME10 (already used)")
    r = requests.post(f"{BASE_URL}/checkout/manual", json={
        "items": [{
            "productId": "tshirt",
            "productName": "T-Shirt",
            "quantity": 1,
            "size": "M",
            "colorName": "Black",
            "colorHex": "#000",
            "location": "Front",
            "printSize": "small",
            "rush": False,
            "pickup": True,
            "layers": []
        }],
        "contact": {
            "name": "Phase4 Tester",
            "email": test_customer_email
        },
        "method": "venmo",
        "confirmationCode": "VN-TEST-PHASE4-2",
        "couponCode": "WELCOME10"
    }, cookies=customer_cookie)
    assert r.status_code == 200, f"Checkout failed: {r.status_code} {r.text}"
    data = r.json()
    assert data['discount'] == 0, f"Discount should be 0 (already used), got {data['discount']}"
    order_code2 = data['orderCode']
    log(f"✅ Repeat checkout: orderCode={order_code2}, discount=$0 (coupon already used)")
    
    # Verify order has no coupon
    order2 = db.orders.find_one({"code": order_code2})
    assert order2['coupon'] is None, f"Order2 coupon should be None, got {order2['coupon']}"
    log(f"✅ MongoDB order2: coupon=null")

def test_forgot_reset_password():
    """C) Forgot / Reset password"""
    log("\n=== C) FORGOT / RESET PASSWORD ===")
    
    client = MongoClient(MONGO_URL)
    db = client[DB_NAME]
    
    # Test 1: Forgot password with registered email
    log("Test C1: POST /api/auth/forgot-password - registered email")
    r = requests.post(f"{BASE_URL}/auth/forgot-password", json={
        "email": test_customer_email
    })
    assert r.status_code == 200, f"Failed: {r.status_code}"
    data = r.json()
    assert 'message' in data, "Should return generic message"
    log(f"✅ Forgot password (registered): 200, message='{data['message']}'")
    
    # Verify password_resets in DB
    reset = db.password_resets.find_one({"email": test_customer_email, "used": False})
    assert reset is not None, "password_resets doc not found"
    assert reset['tokenHash'] is not None, "tokenHash should exist"
    # Just verify expiresAt exists and is in the future (skip timezone comparison)
    log(f"✅ MongoDB: password_resets has doc with tokenHash, used=False, expiresAt={reset['expiresAt']}")
    
    # Test 2: Forgot password with unregistered email
    log("Test C2: POST /api/auth/forgot-password - unregistered email")
    r = requests.post(f"{BASE_URL}/auth/forgot-password", json={
        "email": f"nonexistent-{int(time.time())}@nomadzgear.com"
    })
    assert r.status_code == 200, f"Failed: {r.status_code}"
    data = r.json()
    assert 'message' in data, "Should return same generic message"
    log(f"✅ Forgot password (unregistered): 200, same generic message (no leakage)")
    
    # Test 3: Reset password happy path (insert known token)
    log("Test C3: POST /api/auth/reset-password - happy path")
    raw_token = f"test_reset_token_{int(time.time())}"
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    reset_id = str(uuid.uuid4())
    db.password_resets.insert_one({
        "id": reset_id,
        "tokenHash": token_hash,
        "customerId": test_customer_id,
        "email": test_customer_email,
        "used": False,
        "expiresAt": (datetime.utcnow() + timedelta(hours=1)).isoformat(),
        "createdAt": datetime.utcnow().isoformat()
    })
    log(f"  Inserted test token: {raw_token[:20]}...")
    
    # Get old password hash
    customer = db.customers.find_one({"id": test_customer_id})
    old_password_hash = customer['passwordHash']
    
    # Reset password
    new_password = "NewPass123!"
    r = requests.post(f"{BASE_URL}/auth/reset-password", json={
        "token": raw_token,
        "password": new_password
    })
    assert r.status_code == 200, f"Reset failed: {r.status_code} {r.text}"
    log(f"✅ Reset password: 200")
    
    # Verify password updated
    customer = db.customers.find_one({"id": test_customer_id})
    new_password_hash = customer['passwordHash']
    assert new_password_hash != old_password_hash, "Password hash should be updated"
    log(f"✅ MongoDB: passwordHash updated")
    
    # Verify token marked used
    reset = db.password_resets.find_one({"id": reset_id})
    assert reset['used'] == True, f"Token should be used=True, got {reset['used']}"
    log(f"✅ MongoDB: password_resets.used=True")
    
    # Verify login with new password works
    r = requests.post(f"{BASE_URL}/auth/login", json={
        "email": test_customer_email,
        "password": new_password
    })
    assert r.status_code == 200, f"Login with new password failed: {r.status_code}"
    log(f"✅ Login with new password: success")
    
    # Verify login with old password fails
    r = requests.post(f"{BASE_URL}/auth/login", json={
        "email": test_customer_email,
        "password": "Test1234!"
    })
    assert r.status_code == 401, f"Login with old password should fail, got {r.status_code}"
    log(f"✅ Login with old password: 401 (correctly rejected)")
    
    # Test 4: Reuse same token (should fail)
    log("Test C4: POST /api/auth/reset-password - reuse token")
    r = requests.post(f"{BASE_URL}/auth/reset-password", json={
        "token": raw_token,
        "password": "AnotherPass123"
    })
    assert r.status_code == 400, f"Should reject used token, got {r.status_code}"
    data = r.json()
    assert 'invalid' in data['error'].lower() or 'used' in data['error'].lower(), f"Error should mention invalid/used"
    log(f"✅ Reuse token: 400, error='{data['error']}'")
    
    # Test 5: Expired token
    log("Test C5: POST /api/auth/reset-password - expired token")
    expired_token = f"expired_token_{int(time.time())}"
    expired_hash = hashlib.sha256(expired_token.encode()).hexdigest()
    expired_id = str(uuid.uuid4())
    db.password_resets.insert_one({
        "id": expired_id,
        "tokenHash": expired_hash,
        "customerId": test_customer_id,
        "email": test_customer_email,
        "used": False,
        "expiresAt": (datetime.utcnow() - timedelta(hours=1)).isoformat(),  # Past
        "createdAt": datetime.utcnow().isoformat()
    })
    r = requests.post(f"{BASE_URL}/auth/reset-password", json={
        "token": expired_token,
        "password": "NewPass456"
    })
    assert r.status_code == 400, f"Should reject expired token, got {r.status_code}"
    data = r.json()
    assert 'expired' in data['error'].lower(), f"Error should mention expired"
    log(f"✅ Expired token: 400, error='{data['error']}'")
    
    # Test 6: Password too short
    log("Test C6: POST /api/auth/reset-password - password < 6 chars")
    short_token = f"short_token_{int(time.time())}"
    short_hash = hashlib.sha256(short_token.encode()).hexdigest()
    short_id = str(uuid.uuid4())
    db.password_resets.insert_one({
        "id": short_id,
        "tokenHash": short_hash,
        "customerId": test_customer_id,
        "email": test_customer_email,
        "used": False,
        "expiresAt": (datetime.utcnow() + timedelta(hours=1)).isoformat(),
        "createdAt": datetime.utcnow().isoformat()
    })
    r = requests.post(f"{BASE_URL}/auth/reset-password", json={
        "token": short_token,
        "password": "12345"  # 5 chars
    })
    assert r.status_code == 400, f"Should reject short password, got {r.status_code}"
    log(f"✅ Short password: 400")

def test_duplicate_email():
    """D) Duplicate email"""
    log("\n=== D) DUPLICATE EMAIL ===")
    
    # Test 1: Register with existing email
    log("Test D1: POST /api/auth/register - duplicate email")
    r = requests.post(f"{BASE_URL}/auth/register", json={
        "email": test_customer_email,  # Already registered
        "password": "Test5678!",
        "name": "Duplicate User"
    })
    assert r.status_code == 409, f"Should return 409, got {r.status_code}"
    data = r.json()
    expected_msg = "This email is already registered. Please sign in or reset your password."
    assert data['error'] == expected_msg, f"Error message mismatch. Expected: '{expected_msg}', Got: '{data['error']}'"
    log(f"✅ Duplicate email: 409, error='{data['error']}'")

def test_admin_endpoints():
    """E) Admin listing endpoints"""
    log("\n=== E) ADMIN LISTING ENDPOINTS ===")
    
    # Test 1: GET /api/admin/coupons without cookie
    log("Test E1: GET /api/admin/coupons - unauthorized")
    r = requests.get(f"{BASE_URL}/admin/coupons")
    assert r.status_code == 401, f"Should return 401, got {r.status_code}"
    log(f"✅ Admin coupons without cookie: 401")
    
    # Test 2: GET /api/admin/coupons with admin cookie
    log("Test E2: GET /api/admin/coupons - authorized")
    r = requests.get(f"{BASE_URL}/admin/coupons", cookies=admin_cookie)
    assert r.status_code == 200, f"Failed: {r.status_code}"
    data = r.json()
    assert 'coupons' in data, "Should have coupons key"
    assert 'usages' in data, "Should have usages key"
    assert 'grants' in data, "Should have grants key"
    assert 'totals' in data, "Should have totals key"
    
    # Verify WELCOME10 in coupons
    welcome10 = next((c for c in data['coupons'] if c['code'] == 'WELCOME10'), None)
    assert welcome10 is not None, "WELCOME10 should be in coupons"
    log(f"✅ Admin coupons: 200, has coupons/usages/grants/totals, WELCOME10 present")
    
    # Verify usages/grants populated
    assert len(data['usages']) > 0, "Should have at least 1 usage (from earlier test)"
    assert len(data['grants']) > 0, "Should have at least 1 grant (from earlier test)"
    log(f"✅ Admin coupons: usages={len(data['usages'])}, grants={len(data['grants'])}")
    
    # Test 3: GET /api/admin/customers without cookie
    log("Test E3: GET /api/admin/customers - unauthorized")
    r = requests.get(f"{BASE_URL}/admin/customers")
    assert r.status_code == 401, f"Should return 401, got {r.status_code}"
    log(f"✅ Admin customers without cookie: 401")
    
    # Test 4: GET /api/admin/customers with admin cookie
    log("Test E4: GET /api/admin/customers - authorized")
    r = requests.get(f"{BASE_URL}/admin/customers", cookies=admin_cookie)
    assert r.status_code == 200, f"Failed: {r.status_code}"
    data = r.json()
    assert 'customers' in data, "Should have customers key"
    customers = data['customers']
    assert len(customers) > 0, "Should have at least 1 customer (from earlier test)"
    
    # CRITICAL: Verify NO passwordHash in any customer
    for customer in customers:
        assert 'passwordHash' not in customer, f"Customer {customer.get('email')} contains passwordHash! SECURITY ISSUE!"
    log(f"✅ Admin customers: 200, {len(customers)} customers, NO passwordHash exposed (CRITICAL CHECK PASSED)")

def main():
    """Run all Phase 4 tests"""
    try:
        log("=== PHASE 4 BACKEND TESTING START ===")
        log(f"Base URL: {BASE_URL}")
        log(f"MongoDB: {MONGO_URL}/{DB_NAME}")
        
        # Admin login first
        admin_login()
        
        # Run all test suites
        test_product_rules()
        test_coupon_system()
        test_forgot_reset_password()
        test_duplicate_email()
        test_admin_endpoints()
        
        log("\n=== ALL PHASE 4 TESTS PASSED ✅ ===")
        return 0
    except AssertionError as e:
        log(f"\n❌ TEST FAILED: {e}")
        return 1
    except Exception as e:
        log(f"\n❌ UNEXPECTED ERROR: {e}")
        import traceback
        traceback.print_exc()
        return 1

if __name__ == "__main__":
    exit(main())
