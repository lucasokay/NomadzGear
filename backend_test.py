#!/usr/bin/env python3
"""
Nomadz Gear Phase 2 Backend API Tests
Tests all Phase 2 endpoints including Stripe checkout and manual payment methods
"""

import requests
import json
import sys

BASE_URL = "https://gear-studio-3.preview.emergentagent.com/api"

def print_test(name):
    print(f"\n{'='*80}")
    print(f"TEST: {name}")
    print('='*80)

def print_success(msg):
    print(f"✅ {msg}")

def print_error(msg):
    print(f"❌ {msg}")

def print_info(msg):
    print(f"ℹ️  {msg}")

# Test 1: GET /api/products - verify tshirt has 9 colors and 6 sizes
def test_products():
    print_test("GET /api/products - Verify tshirt has 9 colors and 6 sizes")
    try:
        response = requests.get(f"{BASE_URL}/products", timeout=10)
        print_info(f"Status: {response.status_code}")
        
        if response.status_code != 200:
            print_error(f"Expected status 200, got {response.status_code}")
            return False
        
        data = response.json()
        
        # Check tshirt exists
        if 'products' not in data or 'tshirt' not in data['products']:
            print_error("Products or tshirt not found in response")
            return False
        
        tshirt = data['products']['tshirt']
        
        # Check colors
        colors = tshirt.get('colors', [])
        print_info(f"T-shirt has {len(colors)} colors")
        if len(colors) != 9:
            print_error(f"Expected 9 colors, got {len(colors)}")
            return False
        
        # Verify specific color IDs
        expected_colors = ['black', 'white', 'sport_gray', 'cherry_red', 'maroon', 'military', 'sage', 'natural', 'navy']
        color_ids = [c['id'] for c in colors]
        print_info(f"Color IDs: {color_ids}")
        
        for expected in expected_colors:
            if expected not in color_ids:
                print_error(f"Missing expected color: {expected}")
                return False
        
        print_success("All 9 expected colors present")
        
        # Check sizes
        sizes = tshirt.get('sizes', [])
        print_info(f"T-shirt has {len(sizes)} sizes: {sizes}")
        if len(sizes) != 6:
            print_error(f"Expected 6 sizes, got {len(sizes)}")
            return False
        
        expected_sizes = ['S', 'M', 'L', 'XL', '2XL', '3XL']
        if sizes != expected_sizes:
            print_error(f"Expected sizes {expected_sizes}, got {sizes}")
            return False
        
        print_success("All 6 expected sizes present (S, M, L, XL, 2XL, 3XL)")
        print_success("Products endpoint test PASSED")
        return True
        
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

# Test 2: POST /api/quote - sanity check
def test_quote():
    print_test("POST /api/quote - Sanity check with rush order")
    try:
        payload = {
            "productId": "tshirt",
            "quantity": 10,
            "printSizeId": "medium",
            "locations": 1,
            "rush": True,
            "pickup": False
        }
        
        response = requests.post(f"{BASE_URL}/quote", json=payload, timeout=10)
        print_info(f"Status: {response.status_code}")
        
        if response.status_code != 200:
            print_error(f"Expected status 200, got {response.status_code}")
            return False
        
        data = response.json()
        print_info(f"Response: {json.dumps(data, indent=2)}")
        
        # Verify key fields
        if 'total' not in data:
            print_error("Missing 'total' field")
            return False
        
        # Check that total includes shipping (~9.5) and rush multiplier
        # Base: 18 * 1.15 (medium) = 20.7
        # With 10% discount: 20.7 * 0.9 = 18.63
        # With rush: 18.63 * 1.3 = 24.219
        # Subtotal: 24.219 * 10 = 242.19
        # Shipping: 9.5 (qty 10, not pickup)
        # Total: ~251.69
        
        total = data['total']
        shipping = data.get('shipping', 0)
        
        print_info(f"Total: ${total}, Shipping: ${shipping}")
        
        # Verify shipping is around 9.5
        if abs(shipping - 9.5) > 0.1:
            print_error(f"Expected shipping ~9.5, got {shipping}")
            return False
        
        print_success(f"Quote calculation working correctly (total: ${total}, shipping: ${shipping})")
        print_success("Quote endpoint test PASSED")
        return True
        
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

# Test 3: POST /api/designs - save with multi-layer payload
def test_save_design():
    print_test("POST /api/designs - Save design with multi-layer payload")
    try:
        payload = {
            "config": {
                "productId": "tshirt",
                "colorId": "cherry_red",
                "colorHex": "#a4212b",
                "size": "L",
                "location": "Front",
                "printSizeId": "medium",
                "quantity": 3,
                "rush": False,
                "pickup": True,
                "locations": 1
            },
            "layers": [
                {
                    "id": "l1",
                    "name": "logo.png",
                    "dataUrl": "data:image/png;base64,iVBORw0KGgo=",
                    "width": 800,
                    "height": 800,
                    "x": 0.5,
                    "y": 0.5,
                    "scale": 0.6,
                    "rotation": 0
                }
            ]
        }
        
        response = requests.post(f"{BASE_URL}/designs", json=payload, timeout=10)
        print_info(f"Status: {response.status_code}")
        
        if response.status_code != 200:
            print_error(f"Expected status 200, got {response.status_code}")
            print_info(f"Response: {response.text}")
            return False
        
        data = response.json()
        print_info(f"Response keys: {list(data.keys())}")
        
        # Verify required fields
        if 'id' not in data:
            print_error("Missing 'id' field")
            return False
        
        if 'code' not in data:
            print_error("Missing 'code' field")
            return False
        
        if 'quote' not in data:
            print_error("Missing 'quote' field")
            return False
        
        if 'layers' not in data:
            print_error("Missing 'layers' field")
            return False
        
        # Verify layers are preserved
        if len(data['layers']) != 1:
            print_error(f"Expected 1 layer, got {len(data['layers'])}")
            return False
        
        # Verify no _id leaked
        if '_id' in data:
            print_error("MongoDB _id leaked in response")
            return False
        
        design_id = data['id']
        design_code = data['code']
        
        print_success(f"Design saved with id: {design_id}, code: {design_code}")
        print_success(f"Layers preserved: {len(data['layers'])} layer(s)")
        print_success(f"Quote included: ${data['quote'].get('total', 'N/A')}")
        print_success("Save design endpoint test PASSED")
        
        # Return design code for later retrieval test
        return design_code
        
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

# Test 4: POST /api/checkout/stripe - CRITICAL Stripe Checkout Session creation
def test_stripe_checkout():
    print_test("POST /api/checkout/stripe - CRITICAL Stripe Checkout Session creation")
    try:
        payload = {
            "items": [
                {
                    "productId": "tshirt",
                    "productName": "Custom T-Shirt",
                    "colorName": "Cherry Red",
                    "colorHex": "#a4212b",
                    "size": "L",
                    "location": "Front",
                    "printSize": "medium",
                    "quantity": 2,
                    "rush": False,
                    "pickup": True,
                    "quote": {
                        "total": 41.4,
                        "subtotal": 41.4,
                        "shipping": 0,
                        "unitPrice": 20.7
                    }
                }
            ],
            "contact": {
                "name": "Test User",
                "email": "test@example.com",
                "phone": "555-1234"
            }
        }
        
        response = requests.post(f"{BASE_URL}/checkout/stripe", json=payload, timeout=15)
        print_info(f"Status: {response.status_code}")
        
        data = response.json()
        print_info(f"Response: {json.dumps(data, indent=2)}")
        
        # Check if Stripe rejected the request
        if response.status_code == 400 and 'error' in data:
            print_error(f"Stripe rejected the request: {data['error']}")
            if 'detail' in data:
                print_error(f"Stripe detail: {data['detail']}")
                print_info("⚠️  The restricted key may not have 'checkout_sessions:write' scope")
            return False
        
        if response.status_code != 200:
            print_error(f"Expected status 200, got {response.status_code}")
            return False
        
        # Verify response has url field
        if 'url' not in data:
            print_error("Missing 'url' field in response")
            return False
        
        # Verify url is a Stripe Checkout URL
        url = data['url']
        if not url.startswith('https://checkout.stripe.com/'):
            print_error(f"URL doesn't start with https://checkout.stripe.com/: {url}")
            return False
        
        print_success(f"Stripe Checkout URL created: {url[:60]}...")
        
        # Verify orderCode
        if 'orderCode' not in data:
            print_error("Missing 'orderCode' field")
            return False
        
        order_code = data['orderCode']
        if not order_code.startswith('NZO-'):
            print_error(f"Order code doesn't start with 'NZO-': {order_code}")
            return False
        
        print_success(f"Order code generated: {order_code}")
        
        # Now verify the order was inserted in MongoDB
        # We can't directly query MongoDB from here, but we can check the response structure
        print_success("Stripe checkout endpoint test PASSED")
        print_info("⚠️  Note: Manual verification needed for MongoDB order document with method='stripe', stripeSessionId, and status='pending_payment'")
        
        return True
        
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

# Test 5: GET /api/checkout/stripe/verify - test with invalid session_id
def test_stripe_verify_invalid():
    print_test("GET /api/checkout/stripe/verify - Test with invalid session_id")
    try:
        response = requests.get(f"{BASE_URL}/checkout/stripe/verify?session_id=INVALID", timeout=10)
        print_info(f"Status: {response.status_code}")
        
        if response.status_code != 400:
            print_error(f"Expected status 400, got {response.status_code}")
            return False
        
        data = response.json()
        if 'error' not in data:
            print_error("Expected 'error' field in response")
            return False
        
        print_success(f"Correctly returned 400 with error: {data['error']}")
        print_success("Stripe verify endpoint test PASSED")
        return True
        
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

# Test 6: POST /api/checkout/manual - Test all 3 manual methods
def test_manual_checkout():
    print_test("POST /api/checkout/manual - Test all 3 manual payment methods")
    
    base_items = [
        {
            "productId": "tshirt",
            "productName": "Custom T-Shirt",
            "colorName": "Cherry Red",
            "colorHex": "#a4212b",
            "size": "L",
            "location": "Front",
            "printSize": "medium",
            "quantity": 2,
            "rush": False,
            "pickup": True,
            "quote": {
                "total": 41.4,
                "subtotal": 41.4,
                "shipping": 0,
                "unitPrice": 20.7
            }
        }
    ]
    
    all_passed = True
    
    # Test 6a: Venmo
    print("\n--- Test 6a: Venmo payment ---")
    try:
        payload = {
            "items": base_items,
            "contact": {"name": "John", "email": "j@x.com"},
            "method": "venmo",
            "confirmationCode": "VN-12345"
        }
        
        response = requests.post(f"{BASE_URL}/checkout/manual", json=payload, timeout=10)
        print_info(f"Status: {response.status_code}")
        
        if response.status_code != 200:
            print_error(f"Expected status 200, got {response.status_code}")
            print_info(f"Response: {response.text}")
            all_passed = False
        else:
            data = response.json()
            print_info(f"Response: {json.dumps(data, indent=2)}")
            
            if 'orderCode' not in data or not data['orderCode'].startswith('NZO-'):
                print_error(f"Invalid orderCode: {data.get('orderCode')}")
                all_passed = False
            else:
                print_success(f"Venmo order created: {data['orderCode']}")
            
            if data.get('status') != 'pending_verification':
                print_error(f"Expected status 'pending_verification', got {data.get('status')}")
                all_passed = False
            else:
                print_success("Status correctly set to 'pending_verification'")
    except Exception as e:
        print_error(f"Venmo test exception: {str(e)}")
        all_passed = False
    
    # Test 6b: Zelle
    print("\n--- Test 6b: Zelle payment ---")
    try:
        payload = {
            "items": base_items,
            "contact": {"name": "John", "email": "j@x.com"},
            "method": "zelle",
            "confirmationCode": "ZE-9876"
        }
        
        response = requests.post(f"{BASE_URL}/checkout/manual", json=payload, timeout=10)
        print_info(f"Status: {response.status_code}")
        
        if response.status_code != 200:
            print_error(f"Expected status 200, got {response.status_code}")
            all_passed = False
        else:
            data = response.json()
            if 'orderCode' not in data or not data['orderCode'].startswith('NZO-'):
                print_error(f"Invalid orderCode: {data.get('orderCode')}")
                all_passed = False
            else:
                print_success(f"Zelle order created: {data['orderCode']}")
    except Exception as e:
        print_error(f"Zelle test exception: {str(e)}")
        all_passed = False
    
    # Test 6c: Cash App
    print("\n--- Test 6c: Cash App payment ---")
    try:
        payload = {
            "items": base_items,
            "contact": {"name": "John", "email": "j@x.com"},
            "method": "cashapp",
            "confirmationCode": "CA-5555"
        }
        
        response = requests.post(f"{BASE_URL}/checkout/manual", json=payload, timeout=10)
        print_info(f"Status: {response.status_code}")
        
        if response.status_code != 200:
            print_error(f"Expected status 200, got {response.status_code}")
            all_passed = False
        else:
            data = response.json()
            if 'orderCode' not in data or not data['orderCode'].startswith('NZO-'):
                print_error(f"Invalid orderCode: {data.get('orderCode')}")
                all_passed = False
            else:
                print_success(f"Cash App order created: {data['orderCode']}")
    except Exception as e:
        print_error(f"Cash App test exception: {str(e)}")
        all_passed = False
    
    # Test 6d: Missing confirmationCode
    print("\n--- Test 6d: Missing confirmationCode (should fail) ---")
    try:
        payload = {
            "items": base_items,
            "contact": {"name": "John", "email": "j@x.com"},
            "method": "venmo"
            # No confirmationCode
        }
        
        response = requests.post(f"{BASE_URL}/checkout/manual", json=payload, timeout=10)
        print_info(f"Status: {response.status_code}")
        
        if response.status_code != 400:
            print_error(f"Expected status 400, got {response.status_code}")
            all_passed = False
        else:
            print_success("Correctly rejected missing confirmationCode with 400")
    except Exception as e:
        print_error(f"Missing confirmationCode test exception: {str(e)}")
        all_passed = False
    
    # Test 6e: Invalid method
    print("\n--- Test 6e: Invalid method 'bitcoin' (should fail) ---")
    try:
        payload = {
            "items": base_items,
            "contact": {"name": "John", "email": "j@x.com"},
            "method": "bitcoin",
            "confirmationCode": "BTC-123"
        }
        
        response = requests.post(f"{BASE_URL}/checkout/manual", json=payload, timeout=10)
        print_info(f"Status: {response.status_code}")
        
        if response.status_code != 400:
            print_error(f"Expected status 400, got {response.status_code}")
            all_passed = False
        else:
            print_success("Correctly rejected invalid method 'bitcoin' with 400")
    except Exception as e:
        print_error(f"Invalid method test exception: {str(e)}")
        all_passed = False
    
    if all_passed:
        print_success("\nManual checkout endpoint test PASSED (all 5 scenarios)")
    else:
        print_error("\nManual checkout endpoint test FAILED (some scenarios failed)")
    
    return all_passed

# Test 7: GET /api/designs/{code} - verify retrieval still works
def test_retrieve_design(design_code):
    print_test(f"GET /api/designs/{design_code} - Verify design retrieval")
    try:
        response = requests.get(f"{BASE_URL}/designs/{design_code}", timeout=10)
        print_info(f"Status: {response.status_code}")
        
        if response.status_code != 200:
            print_error(f"Expected status 200, got {response.status_code}")
            return False
        
        data = response.json()
        
        if 'id' not in data or 'code' not in data:
            print_error("Missing id or code in response")
            return False
        
        if data['code'] != design_code:
            print_error(f"Code mismatch: expected {design_code}, got {data['code']}")
            return False
        
        print_success(f"Design retrieved successfully: {design_code}")
        print_success("Design retrieval endpoint test PASSED")
        return True
        
    except Exception as e:
        print_error(f"Exception: {str(e)}")
        return False

def main():
    print("\n" + "="*80)
    print("NOMADZ GEAR PHASE 2 BACKEND API TESTS")
    print("="*80)
    print(f"Base URL: {BASE_URL}")
    print("="*80)
    
    results = {}
    
    # Test 1: Products
    results['products'] = test_products()
    
    # Test 2: Quote
    results['quote'] = test_quote()
    
    # Test 3: Save design
    design_code = test_save_design()
    results['save_design'] = bool(design_code)
    
    # Test 4: Stripe checkout (CRITICAL)
    results['stripe_checkout'] = test_stripe_checkout()
    
    # Test 5: Stripe verify invalid
    results['stripe_verify'] = test_stripe_verify_invalid()
    
    # Test 6: Manual checkout (all methods)
    results['manual_checkout'] = test_manual_checkout()
    
    # Test 7: Retrieve design (if we have a code)
    if design_code:
        results['retrieve_design'] = test_retrieve_design(design_code)
    
    # Summary
    print("\n" + "="*80)
    print("TEST SUMMARY")
    print("="*80)
    
    for test_name, passed in results.items():
        status = "✅ PASSED" if passed else "❌ FAILED"
        print(f"{test_name:30s} {status}")
    
    total = len(results)
    passed = sum(1 for v in results.values() if v)
    
    print("="*80)
    print(f"Total: {passed}/{total} tests passed")
    print("="*80)
    
    if passed == total:
        print("\n🎉 ALL TESTS PASSED!")
        return 0
    else:
        print(f"\n⚠️  {total - passed} test(s) failed")
        return 1

if __name__ == "__main__":
    sys.exit(main())
