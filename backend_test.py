#!/usr/bin/env python3
"""
Backend API Tests for Nomadz Gear Phase 1
Tests all endpoints with expected values from review request
"""

import requests
import json
import sys

# Base URL from .env
BASE_URL = "https://gear-studio-3.preview.emergentagent.com/api"

def test_health_check():
    """Test GET /api/ - health check endpoint"""
    print("\n" + "="*80)
    print("TEST 1: GET /api/ - Health Check")
    print("="*80)
    
    try:
        response = requests.get(f"{BASE_URL}/")
        print(f"Status Code: {response.status_code}")
        print(f"Response: {json.dumps(response.json(), indent=2)}")
        
        if response.status_code != 200:
            print("❌ FAILED: Expected status 200")
            return False
        
        data = response.json()
        if data.get("message") != "Nomadz Gear API":
            print(f"❌ FAILED: Expected message 'Nomadz Gear API', got '{data.get('message')}'")
            return False
        
        if data.get("ok") != True:
            print(f"❌ FAILED: Expected ok=true, got {data.get('ok')}")
            return False
        
        print("✅ PASSED: Health check endpoint working correctly")
        return True
        
    except Exception as e:
        print(f"❌ FAILED: Exception occurred - {str(e)}")
        return False


def test_products_endpoint():
    """Test GET /api/products - product catalog"""
    print("\n" + "="*80)
    print("TEST 2: GET /api/products - Product Catalog")
    print("="*80)
    
    try:
        response = requests.get(f"{BASE_URL}/products")
        print(f"Status Code: {response.status_code}")
        
        if response.status_code != 200:
            print("❌ FAILED: Expected status 200")
            return False
        
        data = response.json()
        print(f"Response keys: {list(data.keys())}")
        
        # Check for required keys
        if "products" not in data:
            print("❌ FAILED: Missing 'products' key")
            return False
        
        if "printSizes" not in data:
            print("❌ FAILED: Missing 'printSizes' key")
            return False
        
        # Check products
        products = data["products"]
        required_products = ["tshirt", "tote", "wallet"]
        for prod_id in required_products:
            if prod_id not in products:
                print(f"❌ FAILED: Missing product '{prod_id}'")
                return False
            
            prod = products[prod_id]
            required_fields = ["name", "basePrice", "colors", "sizes", "printLocations"]
            for field in required_fields:
                if field not in prod:
                    print(f"❌ FAILED: Product '{prod_id}' missing field '{field}'")
                    return False
            
            print(f"  ✓ Product '{prod_id}': {prod['name']} - ${prod['basePrice']}")
        
        # Check printSizes
        print_sizes = data["printSizes"]
        if not isinstance(print_sizes, list):
            print("❌ FAILED: printSizes should be an array")
            return False
        
        expected_sizes = ["small", "medium", "large"]
        for size_id in expected_sizes:
            if not any(ps.get("id") == size_id for ps in print_sizes):
                print(f"❌ FAILED: Missing print size '{size_id}'")
                return False
        
        print(f"  ✓ Print sizes: {[ps['id'] for ps in print_sizes]}")
        print("✅ PASSED: Products endpoint working correctly")
        return True
        
    except Exception as e:
        print(f"❌ FAILED: Exception occurred - {str(e)}")
        return False


def test_quote_tshirt():
    """Test POST /api/quote - T-shirt quote"""
    print("\n" + "="*80)
    print("TEST 3a: POST /api/quote - T-shirt (1 qty, medium, 1 location, no rush, pickup)")
    print("="*80)
    
    try:
        payload = {
            "productId": "tshirt",
            "quantity": 1,
            "printSizeId": "medium",
            "locations": 1,
            "rush": False,
            "pickup": True
        }
        print(f"Request: {json.dumps(payload, indent=2)}")
        
        response = requests.post(f"{BASE_URL}/quote", json=payload)
        print(f"Status Code: {response.status_code}")
        
        if response.status_code != 200:
            print("❌ FAILED: Expected status 200")
            return False
        
        data = response.json()
        print(f"Response: {json.dumps(data, indent=2)}")
        
        # Expected: 18 * 1.15 = 20.70
        expected_total = 20.70
        expected_unit = 20.70
        expected_subtotal = 20.70
        expected_shipping = 0
        expected_turnaround = "5–7 business days"
        
        if abs(data.get("total", 0) - expected_total) > 0.01:
            print(f"❌ FAILED: Expected total ~${expected_total}, got ${data.get('total')}")
            return False
        
        if abs(data.get("unitPrice", 0) - expected_unit) > 0.01:
            print(f"❌ FAILED: Expected unitPrice ~${expected_unit}, got ${data.get('unitPrice')}")
            return False
        
        if abs(data.get("subtotal", 0) - expected_subtotal) > 0.01:
            print(f"❌ FAILED: Expected subtotal ~${expected_subtotal}, got ${data.get('subtotal')}")
            return False
        
        if data.get("shipping") != expected_shipping:
            print(f"❌ FAILED: Expected shipping ${expected_shipping}, got ${data.get('shipping')}")
            return False
        
        if data.get("turnaround") != expected_turnaround:
            print(f"❌ FAILED: Expected turnaround '{expected_turnaround}', got '{data.get('turnaround')}'")
            return False
        
        print("✅ PASSED: T-shirt quote calculated correctly")
        return True
        
    except Exception as e:
        print(f"❌ FAILED: Exception occurred - {str(e)}")
        return False


def test_quote_tote():
    """Test POST /api/quote - Tote bag quote with rush and shipping"""
    print("\n" + "="*80)
    print("TEST 3b: POST /api/quote - Tote (10 qty, large, 2 locations, rush, shipping)")
    print("="*80)
    
    try:
        payload = {
            "productId": "tote",
            "quantity": 10,
            "printSizeId": "large",
            "locations": 2,
            "rush": True,
            "pickup": False
        }
        print(f"Request: {json.dumps(payload, indent=2)}")
        
        response = requests.post(f"{BASE_URL}/quote", json=payload)
        print(f"Status Code: {response.status_code}")
        
        if response.status_code != 200:
            print("❌ FAILED: Expected status 200")
            return False
        
        data = response.json()
        print(f"Response: {json.dumps(data, indent=2)}")
        
        # Expected: unit = (16*1.35 + 1*4) = 25.60 → 10% discount → 23.04 → rush x1.30 = 29.952
        # subtotal ≈ 299.52, shipping 9.5, discountPct=0.1, turnaround "2–3 business days"
        expected_unit = 29.95  # Allow rounding
        expected_subtotal = 299.52
        expected_shipping = 9.5
        expected_discount = 0.1
        expected_turnaround = "2–3 business days"
        
        if abs(data.get("unitPrice", 0) - expected_unit) > 0.02:
            print(f"❌ FAILED: Expected unitPrice ~${expected_unit}, got ${data.get('unitPrice')}")
            return False
        
        if abs(data.get("subtotal", 0) - expected_subtotal) > 0.02:
            print(f"❌ FAILED: Expected subtotal ~${expected_subtotal}, got ${data.get('subtotal')}")
            return False
        
        if data.get("shipping") != expected_shipping:
            print(f"❌ FAILED: Expected shipping ${expected_shipping}, got ${data.get('shipping')}")
            return False
        
        if data.get("discountPct") != expected_discount:
            print(f"❌ FAILED: Expected discountPct {expected_discount}, got {data.get('discountPct')}")
            return False
        
        if data.get("turnaround") != expected_turnaround:
            print(f"❌ FAILED: Expected turnaround '{expected_turnaround}', got '{data.get('turnaround')}'")
            return False
        
        print("✅ PASSED: Tote quote calculated correctly")
        return True
        
    except Exception as e:
        print(f"❌ FAILED: Exception occurred - {str(e)}")
        return False


def test_quote_wallet():
    """Test POST /api/quote - Wallet quote with quantity discount"""
    print("\n" + "="*80)
    print("TEST 3c: POST /api/quote - Wallet (25 qty, small, 1 location, no rush, pickup)")
    print("="*80)
    
    try:
        payload = {
            "productId": "wallet",
            "quantity": 25,
            "printSizeId": "small",
            "locations": 1,
            "rush": False,
            "pickup": True
        }
        print(f"Request: {json.dumps(payload, indent=2)}")
        
        response = requests.post(f"{BASE_URL}/quote", json=payload)
        print(f"Status Code: {response.status_code}")
        
        if response.status_code != 200:
            print("❌ FAILED: Expected status 200")
            return False
        
        data = response.json()
        print(f"Response: {json.dumps(data, indent=2)}")
        
        # Expected: unit = 22 * 1.0 = 22 → 15% discount → 18.70, subtotal 467.5, discountPct=0.15
        expected_unit = 18.70
        expected_subtotal = 467.50
        expected_discount = 0.15
        
        if abs(data.get("unitPrice", 0) - expected_unit) > 0.01:
            print(f"❌ FAILED: Expected unitPrice ~${expected_unit}, got ${data.get('unitPrice')}")
            return False
        
        if abs(data.get("subtotal", 0) - expected_subtotal) > 0.01:
            print(f"❌ FAILED: Expected subtotal ~${expected_subtotal}, got ${data.get('subtotal')}")
            return False
        
        if data.get("discountPct") != expected_discount:
            print(f"❌ FAILED: Expected discountPct {expected_discount}, got {data.get('discountPct')}")
            return False
        
        print("✅ PASSED: Wallet quote calculated correctly")
        return True
        
    except Exception as e:
        print(f"❌ FAILED: Exception occurred - {str(e)}")
        return False


def test_quote_invalid():
    """Test POST /api/quote - Invalid product"""
    print("\n" + "="*80)
    print("TEST 3d: POST /api/quote - Invalid product (should return 400)")
    print("="*80)
    
    try:
        payload = {
            "productId": "mug"
        }
        print(f"Request: {json.dumps(payload, indent=2)}")
        
        response = requests.post(f"{BASE_URL}/quote", json=payload)
        print(f"Status Code: {response.status_code}")
        print(f"Response: {json.dumps(response.json(), indent=2)}")
        
        if response.status_code != 400:
            print(f"❌ FAILED: Expected status 400, got {response.status_code}")
            return False
        
        data = response.json()
        if "error" not in data:
            print("❌ FAILED: Expected 'error' field in response")
            return False
        
        print("✅ PASSED: Invalid product correctly rejected with 400")
        return True
        
    except Exception as e:
        print(f"❌ FAILED: Exception occurred - {str(e)}")
        return False


def test_save_design():
    """Test POST /api/designs - Save a design"""
    print("\n" + "="*80)
    print("TEST 4: POST /api/designs - Save design")
    print("="*80)
    
    try:
        payload = {
            "config": {
                "productId": "tshirt",
                "colorId": "black",
                "size": "L",
                "location": "Front",
                "printSizeId": "medium",
                "quantity": 2,
                "rush": False,
                "pickup": True,
                "locations": 1
            },
            "artwork": {
                "name": "logo.png",
                "dataUrl": "data:image/png;base64,iVBORw0KGgo=",
                "width": 800,
                "height": 800
            },
            "transform": {
                "x": 0.5,
                "y": 0.5,
                "scale": 0.6,
                "rotation": 0
            }
        }
        print(f"Request: {json.dumps(payload, indent=2)}")
        
        response = requests.post(f"{BASE_URL}/designs", json=payload)
        print(f"Status Code: {response.status_code}")
        
        if response.status_code != 200:
            print(f"❌ FAILED: Expected status 200, got {response.status_code}")
            print(f"Response: {response.text}")
            return False, None
        
        data = response.json()
        print(f"Response: {json.dumps(data, indent=2)}")
        
        # Check required fields
        if "id" not in data:
            print("❌ FAILED: Missing 'id' field")
            return False, None
        
        if "code" not in data:
            print("❌ FAILED: Missing 'code' field")
            return False, None
        
        # Check code format (NZ- followed by 6 uppercase chars)
        code = data.get("code", "")
        if not code.startswith("NZ-"):
            print(f"❌ FAILED: Code should start with 'NZ-', got '{code}'")
            return False, None
        
        if len(code) != 9:  # NZ- + 6 chars
            print(f"❌ FAILED: Code should be 9 chars (NZ-XXXXXX), got '{code}' ({len(code)} chars)")
            return False, None
        
        if not code[3:].isupper():
            print(f"❌ FAILED: Code suffix should be uppercase, got '{code}'")
            return False, None
        
        # Check quote object
        if "quote" not in data:
            print("❌ FAILED: Missing 'quote' field")
            return False, None
        
        # Check status
        if data.get("status") != "quote_requested":
            print(f"❌ FAILED: Expected status 'quote_requested', got '{data.get('status')}'")
            return False, None
        
        # Check createdAt
        if "createdAt" not in data:
            print("❌ FAILED: Missing 'createdAt' field")
            return False, None
        
        # Check that _id (Mongo ObjectId) is NOT leaked
        if "_id" in data:
            print("❌ FAILED: Mongo ObjectId '_id' should not be exposed")
            return False, None
        
        print(f"✅ PASSED: Design saved successfully with id={data['id']}, code={data['code']}")
        return True, data
        
    except Exception as e:
        print(f"❌ FAILED: Exception occurred - {str(e)}")
        return False, None


def test_get_design(design_id, design_code):
    """Test GET /api/designs/{id} - Retrieve design by id and code"""
    print("\n" + "="*80)
    print("TEST 5: GET /api/designs/{id} - Retrieve design")
    print("="*80)
    
    all_passed = True
    
    # Test 5a: Get by ID
    print("\n--- Test 5a: Get by ID ---")
    try:
        response = requests.get(f"{BASE_URL}/designs/{design_id}")
        print(f"Status Code: {response.status_code}")
        
        if response.status_code != 200:
            print(f"❌ FAILED: Expected status 200, got {response.status_code}")
            all_passed = False
        else:
            data = response.json()
            print(f"Response: {json.dumps(data, indent=2)}")
            
            if data.get("id") != design_id:
                print(f"❌ FAILED: Expected id '{design_id}', got '{data.get('id')}'")
                all_passed = False
            else:
                print(f"✅ PASSED: Retrieved design by ID successfully")
    except Exception as e:
        print(f"❌ FAILED: Exception occurred - {str(e)}")
        all_passed = False
    
    # Test 5b: Get by code
    print("\n--- Test 5b: Get by code ---")
    try:
        response = requests.get(f"{BASE_URL}/designs/{design_code}")
        print(f"Status Code: {response.status_code}")
        
        if response.status_code != 200:
            print(f"❌ FAILED: Expected status 200, got {response.status_code}")
            all_passed = False
        else:
            data = response.json()
            print(f"Response: {json.dumps(data, indent=2)}")
            
            if data.get("code") != design_code:
                print(f"❌ FAILED: Expected code '{design_code}', got '{data.get('code')}'")
                all_passed = False
            else:
                print(f"✅ PASSED: Retrieved design by code successfully")
    except Exception as e:
        print(f"❌ FAILED: Exception occurred - {str(e)}")
        all_passed = False
    
    # Test 5c: Get with fake ID (should return 404)
    print("\n--- Test 5c: Get with fake ID (should return 404) ---")
    try:
        fake_id = "fake-id-12345"
        response = requests.get(f"{BASE_URL}/designs/{fake_id}")
        print(f"Status Code: {response.status_code}")
        print(f"Response: {json.dumps(response.json(), indent=2)}")
        
        if response.status_code != 404:
            print(f"❌ FAILED: Expected status 404, got {response.status_code}")
            all_passed = False
        else:
            print(f"✅ PASSED: Fake ID correctly returned 404")
    except Exception as e:
        print(f"❌ FAILED: Exception occurred - {str(e)}")
        all_passed = False
    
    return all_passed


def main():
    """Run all backend tests"""
    print("\n" + "="*80)
    print("NOMADZ GEAR PHASE 1 - BACKEND API TESTS")
    print("="*80)
    print(f"Base URL: {BASE_URL}")
    
    results = []
    
    # Test 1: Health check
    results.append(("Health Check", test_health_check()))
    
    # Test 2: Products endpoint
    results.append(("Products Endpoint", test_products_endpoint()))
    
    # Test 3: Quote endpoints
    results.append(("Quote - T-shirt", test_quote_tshirt()))
    results.append(("Quote - Tote", test_quote_tote()))
    results.append(("Quote - Wallet", test_quote_wallet()))
    results.append(("Quote - Invalid Product", test_quote_invalid()))
    
    # Test 4: Save design
    design_passed, design_data = test_save_design()
    results.append(("Save Design", design_passed))
    
    # Test 5: Get design (only if save was successful)
    if design_passed and design_data:
        design_id = design_data.get("id")
        design_code = design_data.get("code")
        results.append(("Get Design", test_get_design(design_id, design_code)))
    else:
        print("\n⚠️  Skipping GET design tests because POST design failed")
        results.append(("Get Design", False))
    
    # Summary
    print("\n" + "="*80)
    print("TEST SUMMARY")
    print("="*80)
    
    passed = sum(1 for _, result in results if result)
    total = len(results)
    
    for test_name, result in results:
        status = "✅ PASSED" if result else "❌ FAILED"
        print(f"{status}: {test_name}")
    
    print(f"\nTotal: {passed}/{total} tests passed")
    
    if passed == total:
        print("\n🎉 All tests passed!")
        sys.exit(0)
    else:
        print(f"\n⚠️  {total - passed} test(s) failed")
        sys.exit(1)


if __name__ == "__main__":
    main()
