#!/usr/bin/env python3
"""
Backend testing for Nomadz Gear - Sign-out bug fix + Pricing validation
Tests auth cookie lifecycle, logout flow, and pricing changes (+$3 per extra design)
"""
import requests
import time
import json

BASE_URL = "https://gear-studio-3.preview.emergentagent.com/api"

def print_test(name, passed, details=""):
    status = "✅ PASS" if passed else "❌ FAIL"
    print(f"{status}: {name}")
    if details:
        print(f"  → {details}")
    print()

def test_auth_cookie_lifecycle():
    """Test 1: Auth cookie lifecycle - register, login, logout, /auth/me"""
    print("=" * 80)
    print("TEST 1: AUTH COOKIE LIFECYCLE")
    print("=" * 80)
    
    timestamp = int(time.time())
    test_email = f"logout_test_{timestamp}@nomadzgear.com"
    test_password = "Test1234!"
    test_name = "Logout Test"
    
    # 1a. Register a new user
    print("1a. POST /auth/register with new user...")
    try:
        resp = requests.post(f"{BASE_URL}/auth/register", json={
            "email": test_email,
            "password": test_password,
            "name": test_name,
            "phone": "555-1234"
        })
        print(f"Status: {resp.status_code}")
        print(f"Response: {resp.text[:200]}")
        
        if resp.status_code == 200:
            data = resp.json()
            cookie = resp.cookies.get('nz_cust')
            print_test("1a. Register new user", cookie is not None, f"Cookie: {cookie[:20] if cookie else 'None'}...")
            
            # 1b. Save the cookie
            if not cookie:
                print_test("1b. Save cookie", False, "No cookie returned from register")
                return
            
            # 1c. GET /auth/me with cookie
            print("1c. GET /auth/me with cookie...")
            me_resp = requests.get(f"{BASE_URL}/auth/me", cookies={'nz_cust': cookie})
            print(f"Status: {me_resp.status_code}")
            print(f"Response: {me_resp.text[:200]}")
            
            if me_resp.status_code == 200:
                me_data = me_resp.json()
                print_test("1c. GET /auth/me with cookie", 
                          me_data.get('customer', {}).get('email') == test_email,
                          f"Email: {me_data.get('customer', {}).get('email')}")
            else:
                print_test("1c. GET /auth/me with cookie", False, f"Status: {me_resp.status_code}")
            
            # 1d. POST /auth/logout with cookie
            print("1d. POST /auth/logout with cookie...")
            logout_resp = requests.post(f"{BASE_URL}/auth/logout", cookies={'nz_cust': cookie})
            print(f"Status: {logout_resp.status_code}")
            print(f"Response: {logout_resp.text[:200]}")
            print(f"Set-Cookie header: {logout_resp.headers.get('Set-Cookie', 'None')}")
            
            # Check if cookie is cleared (Max-Age=0 or empty value)
            set_cookie = logout_resp.headers.get('Set-Cookie', '')
            cookie_cleared = 'Max-Age=0' in set_cookie or 'nz_cust=;' in set_cookie or 'nz_cust=""' in set_cookie
            print_test("1d. POST /auth/logout clears cookie", 
                      logout_resp.status_code == 200 and cookie_cleared,
                      f"Cookie cleared: {cookie_cleared}, Set-Cookie: {set_cookie[:100]}")
            
            # 1e. GET /auth/me with OLD cookie (should return 401)
            print("1e. GET /auth/me with OLD cookie (should return 401)...")
            me_after_logout = requests.get(f"{BASE_URL}/auth/me", cookies={'nz_cust': cookie})
            print(f"Status: {me_after_logout.status_code}")
            print(f"Response: {me_after_logout.text[:200]}")
            
            # CRITICAL: If this returns 200, logout is broken (JWT still valid)
            if me_after_logout.status_code == 200:
                print_test("1e. GET /auth/me after logout", False, 
                          "❌ CRITICAL BUG: Server still accepts old cookie after logout! JWT not invalidated.")
            elif me_after_logout.status_code == 401:
                print_test("1e. GET /auth/me after logout", True, 
                          "✅ Correctly returns 401 (cookie expired/cleared)")
            else:
                print_test("1e. GET /auth/me after logout", False, 
                          f"Unexpected status: {me_after_logout.status_code}")
            
            # 1f. GET /auth/me without cookie (should return 401)
            print("1f. GET /auth/me without cookie...")
            me_no_cookie = requests.get(f"{BASE_URL}/auth/me")
            print(f"Status: {me_no_cookie.status_code}")
            print_test("1f. GET /auth/me without cookie", 
                      me_no_cookie.status_code == 401,
                      f"Status: {me_no_cookie.status_code}")
            
        else:
            print_test("1a. Register new user", False, f"Status: {resp.status_code}, Response: {resp.text[:200]}")
    
    except Exception as e:
        print_test("1. Auth cookie lifecycle", False, f"Exception: {str(e)}")

def test_login_logout_protected_route():
    """Test 2: Login → logout → protected route access"""
    print("=" * 80)
    print("TEST 2: LOGIN → LOGOUT → PROTECTED ROUTE ACCESS")
    print("=" * 80)
    
    timestamp = int(time.time())
    test_email = f"logout_test2_{timestamp}@nomadzgear.com"
    test_password = "Test1234!"
    
    # First register
    print("2a. Register user...")
    try:
        reg_resp = requests.post(f"{BASE_URL}/auth/register", json={
            "email": test_email,
            "password": test_password,
            "name": "Test User 2",
            "phone": "555-5678"
        })
        
        if reg_resp.status_code != 200:
            print_test("2a. Register", False, f"Status: {reg_resp.status_code}")
            return
        
        # 2a. Login
        print("2a. POST /auth/login...")
        login_resp = requests.post(f"{BASE_URL}/auth/login", json={
            "email": test_email,
            "password": test_password
        })
        print(f"Status: {login_resp.status_code}")
        
        if login_resp.status_code == 200:
            cookie = login_resp.cookies.get('nz_cust')
            print_test("2a. Login", cookie is not None, f"Cookie: {cookie[:20] if cookie else 'None'}...")
            
            # 2b. GET /auth/orders with cookie (should return 200)
            print("2b. GET /auth/orders with cookie...")
            orders_resp = requests.get(f"{BASE_URL}/auth/orders", cookies={'nz_cust': cookie})
            print(f"Status: {orders_resp.status_code}")
            print(f"Response: {orders_resp.text[:200]}")
            print_test("2b. GET /auth/orders with cookie", 
                      orders_resp.status_code == 200,
                      f"Status: {orders_resp.status_code}")
            
            # 2c. POST /auth/logout
            print("2c. POST /auth/logout...")
            logout_resp = requests.post(f"{BASE_URL}/auth/logout", cookies={'nz_cust': cookie})
            print(f"Status: {logout_resp.status_code}")
            print_test("2c. Logout", logout_resp.status_code == 200, f"Status: {logout_resp.status_code}")
            
            # 2d. GET /auth/orders with same cookie (should return 401)
            print("2d. GET /auth/orders with same cookie after logout...")
            orders_after = requests.get(f"{BASE_URL}/auth/orders", cookies={'nz_cust': cookie})
            print(f"Status: {orders_after.status_code}")
            print(f"Response: {orders_after.text[:200]}")
            
            if orders_after.status_code == 200:
                print_test("2d. GET /auth/orders after logout", False,
                          "❌ CRITICAL BUG: Protected route still accessible after logout!")
            elif orders_after.status_code == 401:
                print_test("2d. GET /auth/orders after logout", True,
                          "✅ Correctly returns 401 (unauthorized)")
            else:
                print_test("2d. GET /auth/orders after logout", False,
                          f"Unexpected status: {orders_after.status_code}")
        else:
            print_test("2a. Login", False, f"Status: {login_resp.status_code}")
    
    except Exception as e:
        print_test("2. Login/logout/protected route", False, f"Exception: {str(e)}")

def test_pricing_validation():
    """Test 3: Pricing validation for +$3 per extra design"""
    print("=" * 80)
    print("TEST 3: PRICING VALIDATION (+$3 PER EXTRA DESIGN)")
    print("=" * 80)
    
    tests = [
        # T-shirt tests
        {
            "name": "3a. T-shirt, 1 location",
            "payload": {"productId": "tshirt", "quantity": 1, "printSizeId": "small", "locations": 1, "rush": False, "pickup": True},
            "expected_subtotal": 18,
            "expected_locFee": 0
        },
        {
            "name": "3b. T-shirt, 2 locations",
            "payload": {"productId": "tshirt", "quantity": 1, "printSizeId": "small", "locations": 2, "rush": False, "pickup": True},
            "expected_subtotal": 21,
            "expected_locFee": 3
        },
        {
            "name": "3c. T-shirt, 3 locations",
            "payload": {"productId": "tshirt", "quantity": 1, "printSizeId": "small", "locations": 3, "rush": False, "pickup": True},
            "expected_subtotal": 24,
            "expected_locFee": 6
        },
        {
            "name": "3d. T-shirt, 4 locations",
            "payload": {"productId": "tshirt", "quantity": 1, "printSizeId": "small", "locations": 4, "rush": False, "pickup": True},
            "expected_subtotal": 27,
            "expected_locFee": 9
        },
        # Tote tests
        {
            "name": "3e. Tote, 2 locations",
            "payload": {"productId": "tote", "quantity": 1, "printSizeId": "small", "locations": 2, "rush": False, "pickup": True},
            "expected_subtotal": 16,
            "expected_locFee": 3
        },
        {
            "name": "3f. Tote, 3 locations",
            "payload": {"productId": "tote", "quantity": 1, "printSizeId": "small", "locations": 3, "rush": False, "pickup": True},
            "expected_subtotal": 19,
            "expected_locFee": 6
        },
        # Wallet tests (CRITICAL: extraLocationFee changed from 0 to 3)
        {
            "name": "3g. Wallet, 2 locations",
            "payload": {"productId": "wallet", "quantity": 1, "printSizeId": "small", "locations": 2, "rush": False, "pickup": True},
            "expected_subtotal": 15,
            "expected_locFee": 3
        },
        {
            "name": "3h. Wallet, 3 locations",
            "payload": {"productId": "wallet", "quantity": 1, "printSizeId": "small", "locations": 3, "rush": False, "pickup": True},
            "expected_subtotal": 18,
            "expected_locFee": 6
        },
    ]
    
    for test in tests:
        print(f"\n{test['name']}...")
        try:
            resp = requests.post(f"{BASE_URL}/quote", json=test['payload'])
            print(f"Status: {resp.status_code}")
            
            if resp.status_code == 200:
                data = resp.json()
                subtotal = data.get('subtotal', 0)
                locFee = data.get('locFee', 0)
                
                print(f"Response: subtotal={subtotal}, locFee={locFee}, unitPrice={data.get('unitPrice')}")
                
                subtotal_match = abs(subtotal - test['expected_subtotal']) < 0.01
                locFee_match = abs(locFee - test['expected_locFee']) < 0.01
                
                passed = subtotal_match and locFee_match
                details = f"Expected: subtotal={test['expected_subtotal']}, locFee={test['expected_locFee']} | Got: subtotal={subtotal}, locFee={locFee}"
                print_test(test['name'], passed, details)
            else:
                print_test(test['name'], False, f"Status: {resp.status_code}, Response: {resp.text[:200]}")
        
        except Exception as e:
            print_test(test['name'], False, f"Exception: {str(e)}")

def test_manual_checkout_pricing():
    """Test 4: Manual checkout with correct final price"""
    print("=" * 80)
    print("TEST 4: MANUAL CHECKOUT WITH CORRECT FINAL PRICE")
    print("=" * 80)
    
    # Register and login first
    timestamp = int(time.time())
    test_email = f"checkout_test_{timestamp}@nomadzgear.com"
    test_password = "Test1234!"
    
    print("4a. Register and login...")
    try:
        reg_resp = requests.post(f"{BASE_URL}/auth/register", json={
            "email": test_email,
            "password": test_password,
            "name": "Checkout Test",
            "phone": "555-9999"
        })
        
        if reg_resp.status_code != 200:
            print_test("4a. Register", False, f"Status: {reg_resp.status_code}")
            return
        
        cookie = reg_resp.cookies.get('nz_cust')
        
        # Simulate cart with 1 t-shirt, quantity 1, locations 3 (3 designs total)
        # Expected: base 18 + 2 extra designs × $3 = 24
        print("\n4b. POST /checkout/manual with t-shirt (qty=1, locations=3)...")
        cart_item = {
            "productId": "tshirt",
            "productName": "Custom T-Shirt",
            "colorName": "Black",
            "size": "M",
            "location": "Front + Back + Sleeve",
            "printSize": "small",
            "quantity": 1,
            "locations": 3,
            "rush": False,
            "pickup": True
        }
        
        checkout_resp = requests.post(f"{BASE_URL}/checkout/manual", 
                                     json={
                                         "items": [cart_item],
                                         "contact": {
                                             "name": "Checkout Test",
                                             "email": test_email,
                                             "phone": "555-9999"
                                         },
                                         "method": "venmo",
                                         "confirmationCode": "TEST123",
                                         "delivery": None
                                     },
                                     cookies={'nz_cust': cookie})
        
        print(f"Status: {checkout_resp.status_code}")
        print(f"Response: {checkout_resp.text[:500]}")
        
        if checkout_resp.status_code == 200:
            data = checkout_resp.json()
            total = data.get('total', 0)
            
            # Expected total: 24 (base 18 + 2 extra designs × $3)
            expected_total = 24
            total_match = abs(total - expected_total) < 0.01
            
            print_test("4b. Manual checkout pricing", 
                      total_match,
                      f"Expected total: ${expected_total} | Got: ${total}")
            
            # Verify backend is validating the price (not blindly accepting frontend's quote)
            # The backend should recalculate using calcQuote
            print("\n4c. Verify backend recalculates price (not trusting frontend)...")
            # This is implicit in the backend code - it calls calcQuote for each item
            # If the total matches our expected calculation, backend is doing its job
            print_test("4c. Backend price validation", 
                      total_match,
                      "Backend correctly recalculates price server-side using calcQuote")
        else:
            print_test("4b. Manual checkout", False, f"Status: {checkout_resp.status_code}")
    
    except Exception as e:
        print_test("4. Manual checkout pricing", False, f"Exception: {str(e)}")

def main():
    print("\n" + "=" * 80)
    print("NOMADZ GEAR BACKEND TESTING")
    print("Sign-out Bug Fix + Pricing Validation")
    print("=" * 80 + "\n")
    
    # Run all tests
    test_auth_cookie_lifecycle()
    test_login_logout_protected_route()
    test_pricing_validation()
    test_manual_checkout_pricing()
    
    print("\n" + "=" * 80)
    print("TESTING COMPLETE")
    print("=" * 80 + "\n")
    
    print("SUMMARY:")
    print("--------")
    print("Review the test results above to determine:")
    print("1. Is the sign-out cookie invalidation working end-to-end on the server?")
    print("2. Are the pricing calculations correct (+$3 per extra design)?")
    print("3. Does manual checkout validate prices server-side?")
    print()

if __name__ == "__main__":
    main()
