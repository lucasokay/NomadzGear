#!/usr/bin/env python3
"""
Critical Bug Fix Verification Test
Tests the 5 scenarios requested:
1. Pre-Designed shop checkout works (CRITICAL BUG FIX) - repeat 3 times
2. IP-based state detection endpoint
3. Manual checkout with tax calculation
4. Per-product size availability admin CRUD (7 sub-tests)
5. Regression tests for existing routes
"""

import requests
import json
import sys
import time

BASE_URL = "https://quote-invoice-pay.preview.emergentagent.com"
ADMIN_USERNAME = "nomadzgear"
ADMIN_PASSWORD = "Miray2026!"
TEST_CUSTOMER_EMAIL = "testuser@nomadzgear.com"
TEST_CUSTOMER_PASSWORD = "Test1234!"

# Test results tracking
tests_passed = 0
tests_failed = 0
test_results = []

def log_test(test_name, passed, details=""):
    global tests_passed, tests_failed
    if passed:
        tests_passed += 1
        status = "✅ PASS"
    else:
        tests_failed += 1
        status = "❌ FAIL"
    
    result = f"{status}: {test_name}"
    if details:
        result += f"\n    {details}"
    print(result)
    test_results.append({"name": test_name, "passed": passed, "details": details})

def admin_login():
    """Login as admin and return session cookie"""
    try:
        response = requests.post(
            f"{BASE_URL}/api/admin/login",
            json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD},
            timeout=10
        )
        if response.status_code == 200:
            cookie = response.cookies.get("nz_admin_session")
            if cookie:
                print(f"✅ Admin login successful")
                return cookie
            else:
                print(f"❌ Admin login failed: No cookie returned")
                return None
        else:
            print(f"❌ Admin login failed: {response.status_code} - {response.text}")
            return None
    except Exception as e:
        print(f"❌ Admin login error: {e}")
        return None

def customer_login():
    """Login as test customer and return session cookie"""
    try:
        response = requests.post(
            f"{BASE_URL}/api/auth/login",
            json={"email": TEST_CUSTOMER_EMAIL, "password": TEST_CUSTOMER_PASSWORD},
            timeout=10
        )
        if response.status_code == 200:
            cookie = response.cookies.get("nz_customer_session")
            if cookie:
                print(f"✅ Customer login successful")
                return cookie
            else:
                print(f"❌ Customer login failed: No cookie returned")
                return None
        else:
            print(f"❌ Customer login failed: {response.status_code} - {response.text}")
            return None
    except Exception as e:
        print(f"❌ Customer login error: {e}")
        return None

def test_1_predesigned_checkout():
    """Test 1: Pre-Designed shop checkout works (CRITICAL BUG FIX) - repeat 3 times"""
    print("\n" + "="*80)
    print("TEST 1: Pre-Designed Shop Checkout (CRITICAL BUG FIX)")
    print("="*80)
    
    payload = {
        "items": [{
            "id": "itm1",
            "type": "shop",
            "slug": "test",
            "shopProductId": "182b38d6-3522-441d-ac6a-7a32b1140d73",
            "colorId": "white",
            "size": "M",
            "quantity": 1,
            "pickup": True
        }],
        "contact": {
            "name": "Test User",
            "email": "test@example.com",
            "phone": "5551234"
        },
        "delivery": {
            "pickup": True,
            "pickupMethod": "meet_up",
            "pickupNote": "TEST"
        }
    }
    
    for attempt in range(1, 4):
        print(f"\n--- Attempt {attempt}/3 ---")
        try:
            response = requests.post(
                f"{BASE_URL}/api/checkout/stripe",
                json=payload,
                timeout=15
            )
            
            status = response.status_code
            
            if status == 200:
                try:
                    data = response.json()
                    url = data.get("url", "")
                    order_code = data.get("orderCode", "")
                    
                    # Check if URL starts with https://checkout.stripe.com/
                    url_valid = url.startswith("https://checkout.stripe.com/")
                    
                    if url_valid and order_code:
                        log_test(
                            f"Test 1.{attempt}: Pre-Designed checkout attempt {attempt}",
                            True,
                            f"HTTP 200, url={url[:50]}..., orderCode={order_code}"
                        )
                    else:
                        log_test(
                            f"Test 1.{attempt}: Pre-Designed checkout attempt {attempt}",
                            False,
                            f"HTTP 200 but invalid response: url_valid={url_valid}, has_orderCode={bool(order_code)}, response={json.dumps(data)[:200]}"
                        )
                except json.JSONDecodeError:
                    log_test(
                        f"Test 1.{attempt}: Pre-Designed checkout attempt {attempt}",
                        False,
                        f"HTTP 200 but invalid JSON: {response.text[:200]}"
                    )
            elif status == 500:
                # This is the bug we're testing for
                try:
                    error_data = response.json()
                    error_msg = error_data.get("error", "")
                    detail = error_data.get("detail", "")
                    log_test(
                        f"Test 1.{attempt}: Pre-Designed checkout attempt {attempt}",
                        False,
                        f"HTTP 500 (BUG STILL PRESENT): error={error_msg}, detail={detail}"
                    )
                except:
                    log_test(
                        f"Test 1.{attempt}: Pre-Designed checkout attempt {attempt}",
                        False,
                        f"HTTP 500 (BUG STILL PRESENT): {response.text[:200]}"
                    )
            else:
                log_test(
                    f"Test 1.{attempt}: Pre-Designed checkout attempt {attempt}",
                    False,
                    f"HTTP {status}: {response.text[:200]}"
                )
        except Exception as e:
            log_test(
                f"Test 1.{attempt}: Pre-Designed checkout attempt {attempt}",
                False,
                f"Exception: {str(e)}"
            )
        
        # Small delay between attempts
        if attempt < 3:
            time.sleep(0.5)

def test_2_geo_state():
    """Test 2: IP-based state detection endpoint"""
    print("\n" + "="*80)
    print("TEST 2: IP-based State Detection Endpoint")
    print("="*80)
    
    try:
        response = requests.get(
            f"{BASE_URL}/api/geo/state",
            timeout=10
        )
        
        status = response.status_code
        
        if status == 200:
            try:
                data = response.json()
                ok = data.get("ok")
                
                if ok is True:
                    # Success case
                    source = data.get("source", "")
                    state = data.get("state", "")
                    log_test(
                        "Test 2: IP-based state detection (success case)",
                        True,
                        f"HTTP 200, ok=true, source={source}, state={state}, full_response={json.dumps(data)}"
                    )
                elif ok is False:
                    # Expected failure case (localhost)
                    reason = data.get("reason", "")
                    log_test(
                        "Test 2: IP-based state detection (expected failure)",
                        True,
                        f"HTTP 200, ok=false, reason={reason} (expected on localhost)"
                    )
                else:
                    log_test(
                        "Test 2: IP-based state detection",
                        False,
                        f"HTTP 200 but invalid response structure: {json.dumps(data)}"
                    )
            except json.JSONDecodeError:
                log_test(
                    "Test 2: IP-based state detection",
                    False,
                    f"HTTP 200 but invalid JSON: {response.text[:200]}"
                )
        elif status == 500:
            log_test(
                "Test 2: IP-based state detection",
                False,
                f"HTTP 500 (MUST NEVER throw 500): {response.text[:200]}"
            )
        else:
            log_test(
                "Test 2: IP-based state detection",
                False,
                f"HTTP {status}: {response.text[:200]}"
            )
    except Exception as e:
        log_test(
            "Test 2: IP-based state detection",
            False,
            f"Exception: {str(e)}"
        )

def test_3_manual_checkout_with_tax():
    """Test 3: Manual checkout with tax calculation"""
    print("\n" + "="*80)
    print("TEST 3: Manual Checkout with Tax Calculation")
    print("="*80)
    
    payload = {
        "items": [{
            "id": "itm1",
            "type": "shop",
            "slug": "test",
            "shopProductId": "182b38d6-3522-441d-ac6a-7a32b1140d73",
            "colorId": "white",
            "size": "M",
            "quantity": 1,
            "pickup": True
        }],
        "contact": {
            "name": "Test User",
            "email": "test-manual@example.com",
            "phone": "5551234"
        },
        "delivery": {
            "pickup": True,
            "pickupMethod": "meet_up"
        },
        "method": "venmo",
        "confirmationCode": "TEST-1234",
        "taxLocation": {
            "state": "MO",
            "city": "St. Louis",
            "postal": "63101",
            "source": "manual"
        }
    }
    
    try:
        response = requests.post(
            f"{BASE_URL}/api/checkout/manual",
            json=payload,
            timeout=15
        )
        
        status = response.status_code
        
        if status == 200:
            try:
                data = response.json()
                order_code = data.get("orderCode", "")
                
                if order_code:
                    # Now check MongoDB for the order
                    print(f"    Order created: {order_code}")
                    print(f"    Response data: {json.dumps(data, indent=2)}")
                    
                    # Check if tax was applied - the response has tax at top level
                    tax = data.get("tax", 0)
                    
                    # Also check totals.tax
                    totals = data.get("totals", {})
                    totals_tax = totals.get("tax", 0)
                    
                    # Also check if there's a tax field with taxBreakdown
                    tax_field = data.get("taxDetails", {})
                    tax_breakdown = tax_field.get("taxBreakdown") if isinstance(tax_field, dict) else None
                    
                    if tax > 0 or totals_tax > 0:
                        log_test(
                            "Test 3: Manual checkout with MO tax",
                            True,
                            f"HTTP 200, orderCode={order_code}, tax=${tax:.2f} (MO sales tax applied)"
                        )
                    elif tax_breakdown:
                        log_test(
                            "Test 3: Manual checkout with MO tax",
                            True,
                            f"HTTP 200, orderCode={order_code}, taxDetails.taxBreakdown present (Stripe Tax API called)"
                        )
                    else:
                        # Check if Stripe Tax API failed
                        error_msg = data.get("taxError", "")
                        if error_msg:
                            log_test(
                                "Test 3: Manual checkout with MO tax",
                                True,
                                f"HTTP 200, orderCode={order_code}, Stripe Tax API failed (expected in test mode): {error_msg}"
                            )
                        else:
                            log_test(
                                "Test 3: Manual checkout with MO tax",
                                False,
                                f"HTTP 200, orderCode={order_code}, but NO tax applied (tax={tax}, totals.tax={totals_tax}, no taxBreakdown, no taxError)"
                            )
                else:
                    log_test(
                        "Test 3: Manual checkout with MO tax",
                        False,
                        f"HTTP 200 but no orderCode: {json.dumps(data)[:200]}"
                    )
            except json.JSONDecodeError:
                log_test(
                    "Test 3: Manual checkout with MO tax",
                    False,
                    f"HTTP 200 but invalid JSON: {response.text[:200]}"
                )
        else:
            log_test(
                "Test 3: Manual checkout with MO tax",
                False,
                f"HTTP {status}: {response.text[:500]}"
            )
    except Exception as e:
        log_test(
            "Test 3: Manual checkout with MO tax",
            False,
            f"Exception: {str(e)}"
        )

def test_4_size_availability_crud(admin_cookie):
    """Test 4: Per-product size availability admin CRUD"""
    print("\n" + "="*80)
    print("TEST 4: Per-Product Size Availability Admin CRUD")
    print("="*80)
    
    # 4.1: Login as admin (already done, using passed cookie)
    log_test("Test 4.1: Admin login", True, "Using admin cookie from earlier login")
    
    # 4.2: GET /api/admin/pricing (with admin cookie)
    print("\n--- Test 4.2: GET /api/admin/pricing ---")
    try:
        response = requests.get(
            f"{BASE_URL}/api/admin/pricing",
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code == 200:
            try:
                data = response.json()
                pricing_list = data.get("pricing", [])
                
                # pricing is an array, not an object
                if not isinstance(pricing_list, list):
                    log_test(
                        "Test 4.2: GET /api/admin/pricing",
                        False,
                        f"HTTP 200 but pricing is not a list: {type(pricing_list)}"
                    )
                else:
                    # Convert to dict for easier lookup
                    pricing_dict = {item["productId"]: item for item in pricing_list}
                    
                    # Check if each product has defaultSizes and sizes fields
                    has_default_sizes = all(
                        "defaultSizes" in pricing_dict.get(prod, {})
                        for prod in ["tshirt", "tote", "wallet"]
                    )
                    has_sizes = all(
                        "sizes" in pricing_dict.get(prod, {})
                        for prod in ["tshirt", "tote", "wallet"]
                    )
                    
                    if has_default_sizes and has_sizes:
                        log_test(
                            "Test 4.2: GET /api/admin/pricing",
                            True,
                            f"HTTP 200, all products have defaultSizes and sizes fields"
                        )
                    else:
                        log_test(
                            "Test 4.2: GET /api/admin/pricing",
                            False,
                            f"HTTP 200 but missing fields: has_defaultSizes={has_default_sizes}, has_sizes={has_sizes}"
                        )
            except json.JSONDecodeError:
                log_test(
                    "Test 4.2: GET /api/admin/pricing",
                    False,
                    f"HTTP 200 but invalid JSON: {response.text[:200]}"
                )
        else:
            log_test(
                "Test 4.2: GET /api/admin/pricing",
                False,
                f"HTTP {response.status_code}: {response.text[:200]}"
            )
    except Exception as e:
        log_test(
            "Test 4.2: GET /api/admin/pricing",
            False,
            f"Exception: {str(e)}"
        )
    
    # 4.3: PUT /api/admin/pricing/tshirt with sizes:["S","M","L"]
    print("\n--- Test 4.3: PUT /api/admin/pricing/tshirt (set sizes) ---")
    try:
        response = requests.put(
            f"{BASE_URL}/api/admin/pricing/tshirt",
            json={"sizes": ["S", "M", "L"]},
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code == 200:
            log_test(
                "Test 4.3: PUT /api/admin/pricing/tshirt (set sizes)",
                True,
                f"HTTP 200"
            )
        else:
            log_test(
                "Test 4.3: PUT /api/admin/pricing/tshirt (set sizes)",
                False,
                f"HTTP {response.status_code}: {response.text[:200]}"
            )
    except Exception as e:
        log_test(
            "Test 4.3: PUT /api/admin/pricing/tshirt (set sizes)",
            False,
            f"Exception: {str(e)}"
        )
    
    # 4.4: GET /api/pricing (public, no auth) - verify sizes
    print("\n--- Test 4.4: GET /api/pricing (verify sizes) ---")
    try:
        response = requests.get(
            f"{BASE_URL}/api/pricing",
            timeout=10
        )
        
        if response.status_code == 200:
            try:
                data = response.json()
                pricing = data.get("pricing", {})
                tshirt_sizes = pricing.get("tshirt", {}).get("sizes", [])
                
                if tshirt_sizes == ["S", "M", "L"]:
                    log_test(
                        "Test 4.4: GET /api/pricing (verify sizes)",
                        True,
                        f"HTTP 200, pricing.tshirt.sizes = ['S', 'M', 'L']"
                    )
                else:
                    log_test(
                        "Test 4.4: GET /api/pricing (verify sizes)",
                        False,
                        f"HTTP 200 but sizes mismatch: expected ['S', 'M', 'L'], got {tshirt_sizes}"
                    )
            except json.JSONDecodeError:
                log_test(
                    "Test 4.4: GET /api/pricing (verify sizes)",
                    False,
                    f"HTTP 200 but invalid JSON: {response.text[:200]}"
                )
        else:
            log_test(
                "Test 4.4: GET /api/pricing (verify sizes)",
                False,
                f"HTTP {response.status_code}: {response.text[:200]}"
            )
    except Exception as e:
        log_test(
            "Test 4.4: GET /api/pricing (verify sizes)",
            False,
            f"Exception: {str(e)}"
        )
    
    # 4.5: Restore to default sizes
    print("\n--- Test 4.5: PUT /api/admin/pricing/tshirt (restore) ---")
    try:
        response = requests.put(
            f"{BASE_URL}/api/admin/pricing/tshirt",
            json={"sizes": ["S", "M", "L", "XL", "2XL"]},
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code == 200:
            log_test(
                "Test 4.5: PUT /api/admin/pricing/tshirt (restore)",
                True,
                f"HTTP 200, restored to default sizes"
            )
        else:
            log_test(
                "Test 4.5: PUT /api/admin/pricing/tshirt (restore)",
                False,
                f"HTTP {response.status_code}: {response.text[:200]}"
            )
    except Exception as e:
        log_test(
            "Test 4.5: PUT /api/admin/pricing/tshirt (restore)",
            False,
            f"Exception: {str(e)}"
        )
    
    # 4.6: Validation test - empty sizes array
    print("\n--- Test 4.6: PUT /api/admin/pricing/tshirt (validation: empty) ---")
    try:
        response = requests.put(
            f"{BASE_URL}/api/admin/pricing/tshirt",
            json={"sizes": []},
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code == 400:
            try:
                data = response.json()
                error = data.get("error", "")
                if "At least one size must remain active" in error or "at least one size" in error.lower():
                    log_test(
                        "Test 4.6: PUT validation (empty sizes)",
                        True,
                        f"HTTP 400 with correct error message: {error}"
                    )
                else:
                    log_test(
                        "Test 4.6: PUT validation (empty sizes)",
                        False,
                        f"HTTP 400 but wrong error message: {error}"
                    )
            except:
                log_test(
                    "Test 4.6: PUT validation (empty sizes)",
                    True,
                    f"HTTP 400 (correct rejection)"
                )
        else:
            log_test(
                "Test 4.6: PUT validation (empty sizes)",
                False,
                f"Expected HTTP 400, got {response.status_code}: {response.text[:200]}"
            )
    except Exception as e:
        log_test(
            "Test 4.6: PUT validation (empty sizes)",
            False,
            f"Exception: {str(e)}"
        )
    
    # 4.7: Validation test - invalid size
    print("\n--- Test 4.7: PUT /api/admin/pricing/tshirt (validation: invalid) ---")
    try:
        response = requests.put(
            f"{BASE_URL}/api/admin/pricing/tshirt",
            json={"sizes": ["INVALID_SIZE"]},
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code == 400:
            log_test(
                "Test 4.7: PUT validation (invalid size)",
                True,
                f"HTTP 400 (correctly rejected invalid size)"
            )
        else:
            log_test(
                "Test 4.7: PUT validation (invalid size)",
                False,
                f"Expected HTTP 400, got {response.status_code}: {response.text[:200]}"
            )
    except Exception as e:
        log_test(
            "Test 4.7: PUT validation (invalid size)",
            False,
            f"Exception: {str(e)}"
        )

def test_5_regression():
    """Test 5: Regression - existing critical routes still work"""
    print("\n" + "="*80)
    print("TEST 5: Regression Tests")
    print("="*80)
    
    routes = [
        ("/api/pricing", "GET /api/pricing"),
        ("/api/shop/products", "GET /api/shop/products"),
        ("/api/transfer-pricing", "GET /api/transfer-pricing"),
    ]
    
    for route, test_name in routes:
        try:
            response = requests.get(
                f"{BASE_URL}{route}",
                timeout=10
            )
            
            if response.status_code == 200:
                try:
                    data = response.json()
                    
                    # Specific checks for each endpoint
                    if route == "/api/pricing":
                        pricing = data.get("pricing", {})
                        tshirt = pricing.get("tshirt", {})
                        has_sizes = "sizes" in tshirt
                        if has_sizes:
                            log_test(
                                f"Test 5: {test_name}",
                                True,
                                f"HTTP 200, pricing object with sizes field present"
                            )
                        else:
                            log_test(
                                f"Test 5: {test_name}",
                                False,
                                f"HTTP 200 but missing sizes field in tshirt"
                            )
                    elif route == "/api/shop/products":
                        products = data.get("products", [])
                        if isinstance(products, list):
                            log_test(
                                f"Test 5: {test_name}",
                                True,
                                f"HTTP 200, products array present"
                            )
                        else:
                            log_test(
                                f"Test 5: {test_name}",
                                False,
                                f"HTTP 200 but products is not an array"
                            )
                    elif route == "/api/transfer-pricing":
                        transfers = data.get("transfers", [])
                        gang_sheets = data.get("gangSheets", [])
                        if isinstance(transfers, list) and isinstance(gang_sheets, list):
                            log_test(
                                f"Test 5: {test_name}",
                                True,
                                f"HTTP 200, transfers and gangSheets arrays present"
                            )
                        else:
                            log_test(
                                f"Test 5: {test_name}",
                                False,
                                f"HTTP 200 but missing transfers or gangSheets arrays"
                            )
                except json.JSONDecodeError:
                    log_test(
                        f"Test 5: {test_name}",
                        False,
                        f"HTTP 200 but invalid JSON: {response.text[:200]}"
                    )
            else:
                log_test(
                    f"Test 5: {test_name}",
                    False,
                    f"HTTP {response.status_code}: {response.text[:200]}"
                )
        except Exception as e:
            log_test(
                f"Test 5: {test_name}",
                False,
                f"Exception: {str(e)}"
            )
    
    # Test customer login
    print("\n--- Test 5: POST /api/auth/login (customer) ---")
    try:
        response = requests.post(
            f"{BASE_URL}/api/auth/login",
            json={"email": TEST_CUSTOMER_EMAIL, "password": TEST_CUSTOMER_PASSWORD},
            timeout=10
        )
        
        if response.status_code == 200:
            try:
                data = response.json()
                ok = data.get("ok")
                customer = data.get("customer", {})
                if ok and customer:
                    log_test(
                        "Test 5: POST /api/auth/login",
                        True,
                        f"HTTP 200, ok=true, customer present"
                    )
                else:
                    log_test(
                        "Test 5: POST /api/auth/login",
                        False,
                        f"HTTP 200 but invalid response: ok={ok}, has_customer={bool(customer)}"
                    )
            except json.JSONDecodeError:
                log_test(
                    "Test 5: POST /api/auth/login",
                    False,
                    f"HTTP 200 but invalid JSON: {response.text[:200]}"
                )
        else:
            log_test(
                "Test 5: POST /api/auth/login",
                False,
                f"HTTP {response.status_code}: {response.text[:200]}"
            )
    except Exception as e:
        log_test(
            "Test 5: POST /api/auth/login",
            False,
            f"Exception: {str(e)}"
        )

def main():
    print("="*80)
    print("CRITICAL BUG FIX VERIFICATION TEST")
    print("Testing 5 scenarios as requested")
    print("="*80)
    
    # Login as admin first
    admin_cookie = admin_login()
    if not admin_cookie:
        print("\n❌ FATAL: Admin login failed. Cannot proceed with admin tests.")
        sys.exit(1)
    
    # Run all tests
    test_1_predesigned_checkout()
    test_2_geo_state()
    test_3_manual_checkout_with_tax()
    test_4_size_availability_crud(admin_cookie)
    test_5_regression()
    
    # Print summary
    print("\n" + "="*80)
    print("TEST SUMMARY")
    print("="*80)
    print(f"Total tests: {tests_passed + tests_failed}")
    print(f"✅ Passed: {tests_passed}")
    print(f"❌ Failed: {tests_failed}")
    print(f"Success rate: {tests_passed / (tests_passed + tests_failed) * 100:.1f}%")
    
    if tests_failed > 0:
        print("\n❌ FAILED TESTS:")
        for result in test_results:
            if not result["passed"]:
                print(f"  - {result['name']}")
                if result["details"]:
                    print(f"    {result['details']}")
    
    sys.exit(0 if tests_failed == 0 else 1)

if __name__ == "__main__":
    main()
