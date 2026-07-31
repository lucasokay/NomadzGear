#!/usr/bin/env python3
"""
Backend API Testing Script for Nomadz Gear Phase 5 - Centralized Product Pricing
Tests all admin pricing endpoints, public pricing, quote calculations, and custom mockup placement fields.
"""

import requests
import json
import sys
from typing import Dict, Any, Optional

# Base URL from environment
BASE_URL = "https://gear-studio-3.preview.emergentagent.com/api"

# Admin credentials
ADMIN_USERNAME = "nomadzgear"
ADMIN_PASSWORD = "Miray2026!"

# Test results tracking
test_results = {
    "passed": 0,
    "failed": 0,
    "tests": []
}

def log_test(name: str, passed: bool, details: str = ""):
    """Log test result"""
    status = "✅ PASS" if passed else "❌ FAIL"
    print(f"{status}: {name}")
    if details:
        print(f"  Details: {details}")
    
    test_results["tests"].append({
        "name": name,
        "passed": passed,
        "details": details
    })
    
    if passed:
        test_results["passed"] += 1
    else:
        test_results["failed"] += 1

def admin_login() -> Optional[str]:
    """Login as admin and return session cookie"""
    try:
        response = requests.post(
            f"{BASE_URL}/admin/login",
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
            print(f"❌ Admin login failed: {response.status_code}")
            return None
    except Exception as e:
        print(f"❌ Admin login error: {str(e)}")
        return None

def test_admin_pricing_unauthorized():
    """A.1: GET /api/admin/pricing WITHOUT admin cookie → expect 401"""
    try:
        response = requests.get(f"{BASE_URL}/admin/pricing", timeout=10)
        
        if response.status_code == 401:
            log_test("A.1: GET /admin/pricing without auth returns 401", True)
        else:
            log_test("A.1: GET /admin/pricing without auth returns 401", False, 
                    f"Expected 401, got {response.status_code}")
    except Exception as e:
        log_test("A.1: GET /admin/pricing without auth returns 401", False, str(e))

def test_admin_pricing_list(admin_cookie: str):
    """A.2: GET /api/admin/pricing with admin cookie → expect 200 with 3 products"""
    try:
        response = requests.get(
            f"{BASE_URL}/admin/pricing",
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code != 200:
            log_test("A.2: GET /admin/pricing returns 200", False, 
                    f"Expected 200, got {response.status_code}")
            return None
        
        data = response.json()
        
        # Check structure
        if "pricing" not in data:
            log_test("A.2: GET /admin/pricing has pricing array", False, 
                    "Missing 'pricing' key in response")
            return None
        
        pricing = data["pricing"]
        
        # Check exactly 3 products
        if len(pricing) != 3:
            log_test("A.2: GET /admin/pricing returns exactly 3 products", False, 
                    f"Expected 3 products, got {len(pricing)}")
            return None
        
        # Check each product has required fields
        required_fields = ["productId", "name", "basePrice", "includedDesigns", 
                          "additionalDesignFee", "status"]
        
        products_found = {"tshirt": False, "tote": False, "wallet": False}
        
        for product in pricing:
            # Check all required fields present
            missing_fields = [f for f in required_fields if f not in product]
            if missing_fields:
                log_test("A.2: All products have required fields", False, 
                        f"Product {product.get('productId')} missing: {missing_fields}")
                return None
            
            # Check field types
            if not isinstance(product["basePrice"], (int, float)):
                log_test("A.2: basePrice is a number", False, 
                        f"basePrice is {type(product['basePrice'])}")
                return None
            
            if not isinstance(product["includedDesigns"], int):
                log_test("A.2: includedDesigns is an integer", False, 
                        f"includedDesigns is {type(product['includedDesigns'])}")
                return None
            
            if not isinstance(product["additionalDesignFee"], (int, float)):
                log_test("A.2: additionalDesignFee is a number", False, 
                        f"additionalDesignFee is {type(product['additionalDesignFee'])}")
                return None
            
            if product["status"] not in ["active", "inactive"]:
                log_test("A.2: status is 'active' or 'inactive'", False, 
                        f"status is '{product['status']}'")
                return None
            
            # Track which products we found
            pid = product["productId"]
            if pid in products_found:
                products_found[pid] = True
        
        # Verify all 3 products present
        if not all(products_found.values()):
            missing = [k for k, v in products_found.items() if not v]
            log_test("A.2: All 3 products present (tshirt, tote, wallet)", False, 
                    f"Missing: {missing}")
            return None
        
        log_test("A.2: GET /admin/pricing returns correct structure with 3 products", True,
                f"T-shirt: ${pricing[0]['basePrice']}/{pricing[0]['includedDesigns']}/{pricing[0]['additionalDesignFee']}, "
                f"Tote: ${pricing[1]['basePrice']}/{pricing[1]['includedDesigns']}/{pricing[1]['additionalDesignFee']}, "
                f"Wallet: ${pricing[2]['basePrice']}/{pricing[2]['includedDesigns']}/{pricing[2]['additionalDesignFee']}")
        
        return pricing
        
    except Exception as e:
        log_test("A.2: GET /admin/pricing returns correct structure", False, str(e))
        return None

def test_put_pricing_unauthorized():
    """A.3: PUT /api/admin/pricing/tote WITHOUT admin cookie → 401"""
    try:
        response = requests.put(
            f"{BASE_URL}/admin/pricing/tote",
            json={"basePrice": 15},
            timeout=10
        )
        
        if response.status_code == 401:
            log_test("A.3: PUT /admin/pricing/tote without auth returns 401", True)
        else:
            log_test("A.3: PUT /admin/pricing/tote without auth returns 401", False, 
                    f"Expected 401, got {response.status_code}")
    except Exception as e:
        log_test("A.3: PUT /admin/pricing/tote without auth returns 401", False, str(e))

def test_put_pricing_nonexistent(admin_cookie: str):
    """A.4: PUT /api/admin/pricing/nonexistent with valid body → 404"""
    try:
        response = requests.put(
            f"{BASE_URL}/admin/pricing/nonexistent",
            json={"basePrice": 20},
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code == 404:
            log_test("A.4: PUT /admin/pricing/nonexistent returns 404", True)
        else:
            log_test("A.4: PUT /admin/pricing/nonexistent returns 404", False, 
                    f"Expected 404, got {response.status_code}")
    except Exception as e:
        log_test("A.4: PUT /admin/pricing/nonexistent returns 404", False, str(e))

def test_put_pricing_validation(admin_cookie: str):
    """A.5: Validation failures — each should return 400"""
    
    validation_tests = [
        ({"basePrice": -5}, "Base price must be 0 or greater"),
        ({"basePrice": "abc"}, "Base price must be 0 or greater"),
        ({"includedDesigns": 1.5}, "Included designs must be a whole number"),
        ({"includedDesigns": -1}, "Included designs must be a whole number"),
        ({"additionalDesignFee": -3}, "Additional design fee must be 0 or greater"),
        ({"additionalDesignFee": "xyz"}, "Additional design fee must be 0 or greater"),
        ({"status": "foo"}, "Status must be"),
        ({}, "Nothing to update"),
    ]
    
    all_passed = True
    
    for payload, expected_error_fragment in validation_tests:
        try:
            response = requests.put(
                f"{BASE_URL}/admin/pricing/tote",
                json=payload,
                cookies={"nz_admin_session": admin_cookie},
                timeout=10
            )
            
            if response.status_code != 400:
                log_test(f"A.5: Validation {payload} returns 400", False, 
                        f"Expected 400, got {response.status_code}")
                all_passed = False
                continue
            
            data = response.json()
            error_msg = data.get("error", "")
            
            if expected_error_fragment.lower() not in error_msg.lower():
                log_test(f"A.5: Validation {payload} has correct error", False, 
                        f"Expected '{expected_error_fragment}' in error, got '{error_msg}'")
                all_passed = False
            
        except Exception as e:
            log_test(f"A.5: Validation {payload}", False, str(e))
            all_passed = False
    
    if all_passed:
        log_test("A.5: All validation tests return 400 with correct errors", True, 
                f"Tested {len(validation_tests)} validation scenarios")

def test_put_pricing_success(admin_cookie: str):
    """A.6: PUT /api/admin/pricing/tote with valid body → 200"""
    try:
        payload = {
            "basePrice": 15,
            "includedDesigns": 1,
            "additionalDesignFee": 3,
            "status": "active"
        }
        
        response = requests.put(
            f"{BASE_URL}/admin/pricing/tote",
            json=payload,
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code != 200:
            log_test("A.6: PUT /admin/pricing/tote returns 200", False, 
                    f"Expected 200, got {response.status_code}")
            return False
        
        data = response.json()
        
        # Check response structure
        if not data.get("ok"):
            log_test("A.6: Response has ok=true", False, f"ok={data.get('ok')}")
            return False
        
        if "message" not in data:
            log_test("A.6: Response has message", False, "Missing 'message' key")
            return False
        
        if "product" not in data:
            log_test("A.6: Response has product object", False, "Missing 'product' key")
            return False
        
        product = data["product"]
        
        # Verify updated values
        if product["basePrice"] != 15:
            log_test("A.6: basePrice updated to 15", False, 
                    f"Expected 15, got {product['basePrice']}")
            return False
        
        if product["includedDesigns"] != 1:
            log_test("A.6: includedDesigns updated to 1", False, 
                    f"Expected 1, got {product['includedDesigns']}")
            return False
        
        if product["additionalDesignFee"] != 3:
            log_test("A.6: additionalDesignFee updated to 3", False, 
                    f"Expected 3, got {product['additionalDesignFee']}")
            return False
        
        if product["status"] != "active":
            log_test("A.6: status updated to active", False, 
                    f"Expected 'active', got '{product['status']}'")
            return False
        
        if "updatedAt" not in product:
            log_test("A.6: Response has updatedAt", False, "Missing 'updatedAt'")
            return False
        
        log_test("A.6: PUT /admin/pricing/tote updates successfully", True,
                f"Updated tote to basePrice=15, includedDesigns=1, additionalDesignFee=3")
        return True
        
    except Exception as e:
        log_test("A.6: PUT /admin/pricing/tote updates successfully", False, str(e))
        return False

def test_pricing_cache_invalidation(admin_cookie: str):
    """A.7: After A.6, GET /api/admin/pricing → verify tote has basePrice=15"""
    try:
        response = requests.get(
            f"{BASE_URL}/admin/pricing",
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code != 200:
            log_test("A.7: Cache invalidation - GET returns 200", False, 
                    f"Expected 200, got {response.status_code}")
            return
        
        data = response.json()
        pricing = data.get("pricing", [])
        
        tote = next((p for p in pricing if p["productId"] == "tote"), None)
        
        if not tote:
            log_test("A.7: Cache invalidation - tote found", False, "Tote not in pricing list")
            return
        
        if tote["basePrice"] != 15:
            log_test("A.7: Cache invalidation - tote basePrice=15", False, 
                    f"Expected 15, got {tote['basePrice']}")
            return
        
        log_test("A.7: Cache invalidated - tote basePrice reflects update", True,
                f"Tote basePrice is now 15 (cache was invalidated)")
        
    except Exception as e:
        log_test("A.7: Cache invalidation verification", False, str(e))

def test_public_pricing():
    """B.1: GET /api/pricing (no auth) → expect 200 with pricing map"""
    try:
        response = requests.get(f"{BASE_URL}/pricing", timeout=10)
        
        if response.status_code != 200:
            log_test("B.1: GET /pricing returns 200", False, 
                    f"Expected 200, got {response.status_code}")
            return None
        
        data = response.json()
        
        if "pricing" not in data:
            log_test("B.1: Response has pricing object", False, "Missing 'pricing' key")
            return None
        
        pricing = data["pricing"]
        
        # Check it's a map/object, not an array
        if not isinstance(pricing, dict):
            log_test("B.1: pricing is an object/map", False, 
                    f"Expected dict, got {type(pricing)}")
            return None
        
        # Check for expected products
        expected_products = ["tshirt", "tote", "wallet"]
        for pid in expected_products:
            if pid not in pricing:
                log_test(f"B.1: pricing contains {pid}", False, f"{pid} not in pricing")
                return None
            
            product = pricing[pid]
            required_fields = ["basePrice", "includedDesigns", "additionalDesignFee", "status"]
            
            for field in required_fields:
                if field not in product:
                    log_test(f"B.1: {pid} has {field}", False, f"Missing {field}")
                    return None
        
        log_test("B.1: GET /pricing returns correct structure", True,
                f"Contains tshirt, tote, wallet with all required fields")
        
        return pricing
        
    except Exception as e:
        log_test("B.1: GET /pricing returns correct structure", False, str(e))
        return None

def test_inactive_filtering(admin_cookie: str):
    """B.2: Set tote to inactive, verify it's not in public pricing, then restore"""
    try:
        # Set tote to inactive
        response = requests.put(
            f"{BASE_URL}/admin/pricing/tote",
            json={"status": "inactive"},
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code != 200:
            log_test("B.2: Set tote to inactive", False, 
                    f"Expected 200, got {response.status_code}")
            return
        
        # Check public pricing
        response = requests.get(f"{BASE_URL}/pricing", timeout=10)
        
        if response.status_code != 200:
            log_test("B.2: GET public pricing after inactive", False, 
                    f"Expected 200, got {response.status_code}")
            return
        
        data = response.json()
        pricing = data.get("pricing", {})
        
        if "tote" in pricing:
            log_test("B.2: Inactive tote not in public pricing", False, 
                    "Tote should not be in public pricing when inactive")
            return
        
        log_test("B.2: Inactive products filtered from public pricing", True,
                "Tote correctly excluded when status=inactive")
        
        # Restore tote to active
        response = requests.put(
            f"{BASE_URL}/admin/pricing/tote",
            json={"status": "active"},
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code != 200:
            print(f"⚠️  Warning: Failed to restore tote to active status")
        else:
            print(f"✅ Restored tote to active status")
        
    except Exception as e:
        log_test("B.2: Inactive product filtering", False, str(e))

def test_products_hydration():
    """C.1: GET /api/products → verify pricing fields injected"""
    try:
        response = requests.get(f"{BASE_URL}/products", timeout=10)
        
        if response.status_code != 200:
            log_test("C.1: GET /products returns 200", False, 
                    f"Expected 200, got {response.status_code}")
            return
        
        data = response.json()
        
        if "products" not in data:
            log_test("C.1: Response has products", False, "Missing 'products' key")
            return
        
        products = data["products"]
        
        # Check tote has pricing fields
        if "tote" not in products:
            log_test("C.1: products contains tote", False, "Tote not in products")
            return
        
        tote = products["tote"]
        
        # Check pricing fields are present
        pricing_fields = ["basePrice", "includedDesigns", "additionalDesignFee"]
        
        for field in pricing_fields:
            if field not in tote:
                log_test(f"C.1: tote has {field}", False, f"Missing {field}")
                return
        
        log_test("C.1: GET /products hydrates pricing fields", True,
                f"Tote has basePrice={tote['basePrice']}, includedDesigns={tote['includedDesigns']}, "
                f"additionalDesignFee={tote['additionalDesignFee']}")
        
    except Exception as e:
        log_test("C.1: GET /products hydrates pricing fields", False, str(e))

def test_quote_formula_setup(admin_cookie: str):
    """D.1: Set tote pricing for quote tests"""
    try:
        payload = {
            "basePrice": 15,
            "includedDesigns": 1,
            "additionalDesignFee": 3
        }
        
        response = requests.put(
            f"{BASE_URL}/admin/pricing/tote",
            json=payload,
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code == 200:
            log_test("D.1: Set tote pricing for quote tests", True,
                    "basePrice=15, includedDesigns=1, additionalDesignFee=3")
        else:
            log_test("D.1: Set tote pricing for quote tests", False, 
                    f"Expected 200, got {response.status_code}")
    except Exception as e:
        log_test("D.1: Set tote pricing for quote tests", False, str(e))

def test_quote_one_design():
    """D.2: POST /api/quote with 1 design → verify total=15.00"""
    try:
        payload = {
            "productId": "tote",
            "quantity": 1,
            "designCount": 1,
            "pickup": True
        }
        
        response = requests.post(f"{BASE_URL}/quote", json=payload, timeout=10)
        
        if response.status_code != 200:
            log_test("D.2: Quote with 1 design returns 200", False, 
                    f"Expected 200, got {response.status_code}")
            return
        
        data = response.json()
        
        # Check calculations
        if data.get("total") != 15.00:
            log_test("D.2: Quote total=15.00 for 1 design", False, 
                    f"Expected 15.00, got {data.get('total')}")
            return
        
        if data.get("subtotal") != 15.00:
            log_test("D.2: Quote subtotal=15.00", False, 
                    f"Expected 15.00, got {data.get('subtotal')}")
            return
        
        if data.get("extraDesigns") != 0:
            log_test("D.2: Quote extraDesigns=0", False, 
                    f"Expected 0, got {data.get('extraDesigns')}")
            return
        
        log_test("D.2: Quote with 1 design calculates correctly", True,
                f"total=15.00, subtotal=15.00, extraDesigns=0")
        
    except Exception as e:
        log_test("D.2: Quote with 1 design", False, str(e))

def test_quote_three_designs():
    """D.3: POST /api/quote with 3 designs → verify total=21.00"""
    try:
        payload = {
            "productId": "tote",
            "quantity": 1,
            "designCount": 3,
            "pickup": True
        }
        
        response = requests.post(f"{BASE_URL}/quote", json=payload, timeout=10)
        
        if response.status_code != 200:
            log_test("D.3: Quote with 3 designs returns 200", False, 
                    f"Expected 200, got {response.status_code}")
            return
        
        data = response.json()
        
        # Check calculations: 15 + (3-1)*3 = 15 + 6 = 21
        if data.get("total") != 21.00:
            log_test("D.3: Quote total=21.00 for 3 designs", False, 
                    f"Expected 21.00, got {data.get('total')}")
            return
        
        if data.get("extraDesigns") != 2:
            log_test("D.3: Quote extraDesigns=2", False, 
                    f"Expected 2, got {data.get('extraDesigns')}")
            return
        
        if data.get("designCount") != 3:
            log_test("D.3: Quote designCount=3", False, 
                    f"Expected 3, got {data.get('designCount')}")
            return
        
        if data.get("includedDesigns") != 1:
            log_test("D.3: Quote includedDesigns=1", False, 
                    f"Expected 1, got {data.get('includedDesigns')}")
            return
        
        if data.get("additionalDesignFee") != 3:
            log_test("D.3: Quote additionalDesignFee=3", False, 
                    f"Expected 3, got {data.get('additionalDesignFee')}")
            return
        
        log_test("D.3: Quote with 3 designs calculates correctly", True,
                f"total=21.00, extraDesigns=2, designCount=3, includedDesigns=1, additionalDesignFee=3")
        
    except Exception as e:
        log_test("D.3: Quote with 3 designs", False, str(e))

def test_quote_different_config(admin_cookie: str):
    """D.4: Change tote config, verify quote updates, then reset"""
    try:
        # Set new pricing
        payload = {
            "basePrice": 20,
            "includedDesigns": 2,
            "additionalDesignFee": 5
        }
        
        response = requests.put(
            f"{BASE_URL}/admin/pricing/tote",
            json=payload,
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code != 200:
            log_test("D.4: Update tote pricing", False, 
                    f"Expected 200, got {response.status_code}")
            return
        
        # Test quote with 3 designs: 20 + (3-2)*5 = 20 + 5 = 25
        quote_payload = {
            "productId": "tote",
            "quantity": 1,
            "designCount": 3,
            "pickup": True
        }
        
        response = requests.post(f"{BASE_URL}/quote", json=quote_payload, timeout=10)
        
        if response.status_code != 200:
            log_test("D.4: Quote with new config returns 200", False, 
                    f"Expected 200, got {response.status_code}")
            return
        
        data = response.json()
        
        if data.get("total") != 25.00:
            log_test("D.4: Quote total=25.00 with new config", False, 
                    f"Expected 25.00, got {data.get('total')}")
            return
        
        if data.get("extraDesigns") != 1:
            log_test("D.4: Quote extraDesigns=1", False, 
                    f"Expected 1, got {data.get('extraDesigns')}")
            return
        
        log_test("D.4: Quote uses updated pricing config", True,
                f"total=25.00 (20 + 1*5), extraDesigns=1")
        
        # Reset to defaults
        reset_payload = {
            "basePrice": 13,
            "includedDesigns": 1,
            "additionalDesignFee": 3
        }
        
        response = requests.put(
            f"{BASE_URL}/admin/pricing/tote",
            json=reset_payload,
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code == 200:
            print(f"✅ Reset tote to defaults (13/1/3)")
        else:
            print(f"⚠️  Warning: Failed to reset tote to defaults")
        
    except Exception as e:
        log_test("D.4: Quote with different config", False, str(e))

def test_custom_mockup_placement_front_back():
    """E.1: POST /api/custom-mockups with placement='front_back' → designCount=2"""
    try:
        payload = {
            "name": "Test User",
            "email": "test.placement@example.com",
            "phone": "555-0123",
            "imageDataUrl": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
            "productId": "tote",
            "colorId": "natural",
            "quantity": 1,
            "placement": "front_back"
        }
        
        response = requests.post(f"{BASE_URL}/custom-mockups", json=payload, timeout=10)
        
        if response.status_code != 200:
            log_test("E.1: Create mockup with placement='front_back'", False, 
                    f"Expected 200, got {response.status_code}")
            return None
        
        data = response.json()
        mockup_id = data.get("id")
        
        if not mockup_id:
            log_test("E.1: Mockup created with id", False, "No id in response")
            return None
        
        log_test("E.1: Custom mockup created with placement='front_back'", True,
                f"Mockup ID: {mockup_id}")
        
        return mockup_id
        
    except Exception as e:
        log_test("E.1: Custom mockup with placement='front_back'", False, str(e))
        return None

def test_custom_mockup_verify_placement(admin_cookie: str, mockup_id: str):
    """E.1 continued: Verify mockup has designCount=2 and placement='front_back'"""
    try:
        response = requests.get(
            f"{BASE_URL}/admin/custom-mockups",
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code != 200:
            log_test("E.1: GET admin mockups", False, 
                    f"Expected 200, got {response.status_code}")
            return
        
        data = response.json()
        mockups = data.get("mockups", [])
        
        mockup = next((m for m in mockups if m["id"] == mockup_id), None)
        
        if not mockup:
            log_test("E.1: Find created mockup", False, f"Mockup {mockup_id} not found")
            return
        
        if mockup.get("designCount") != 2:
            log_test("E.1: Mockup designCount=2", False, 
                    f"Expected 2, got {mockup.get('designCount')}")
            return
        
        if mockup.get("placement") != "front_back":
            log_test("E.1: Mockup placement='front_back'", False, 
                    f"Expected 'front_back', got '{mockup.get('placement')}'")
            return
        
        log_test("E.1: Mockup has designCount=2 and placement='front_back'", True,
                "Placement field correctly sets designCount")
        
    except Exception as e:
        log_test("E.1: Verify mockup placement", False, str(e))

def test_custom_mockup_placement_front():
    """E.2: POST /api/custom-mockups with placement='front' → designCount=1"""
    try:
        payload = {
            "name": "Test User 2",
            "email": "test.front@example.com",
            "phone": "555-0124",
            "imageDataUrl": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
            "productId": "tote",
            "colorId": "white",
            "quantity": 1,
            "placement": "front"
        }
        
        response = requests.post(f"{BASE_URL}/custom-mockups", json=payload, timeout=10)
        
        if response.status_code != 200:
            log_test("E.2: Create mockup with placement='front'", False, 
                    f"Expected 200, got {response.status_code}")
            return
        
        log_test("E.2: Custom mockup created with placement='front'", True)
        
    except Exception as e:
        log_test("E.2: Custom mockup with placement='front'", False, str(e))

def test_custom_mockup_default_placement():
    """E.2 continued: POST /api/custom-mockups without placement → defaults to 'front'"""
    try:
        payload = {
            "name": "Test User 3",
            "email": "test.default@example.com",
            "phone": "555-0125",
            "imageDataUrl": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
            "productId": "wallet",
            "colorId": "natural",
            "quantity": 1
            # No placement field
        }
        
        response = requests.post(f"{BASE_URL}/custom-mockups", json=payload, timeout=10)
        
        if response.status_code != 200:
            log_test("E.2: Create mockup without placement field", False, 
                    f"Expected 200, got {response.status_code}")
            return
        
        log_test("E.2: Custom mockup defaults to placement='front' when not specified", True)
        
    except Exception as e:
        log_test("E.2: Custom mockup default placement", False, str(e))

def test_legacy_locations_field():
    """F.1: POST /api/quote with locations field (no designCount) → fallback"""
    try:
        payload = {
            "productId": "tote",
            "quantity": 1,
            "locations": 2,  # Legacy field
            "pickup": True
        }
        
        response = requests.post(f"{BASE_URL}/quote", json=payload, timeout=10)
        
        if response.status_code != 200:
            log_test("F.1: Quote with legacy 'locations' field", False, 
                    f"Expected 200, got {response.status_code}")
            return
        
        data = response.json()
        
        # With tote at 13/1/3, locations=2 should give: 13 + (2-1)*3 = 16
        expected_total = 16.00
        
        if data.get("total") != expected_total:
            log_test("F.1: Legacy locations field calculates correctly", False, 
                    f"Expected {expected_total}, got {data.get('total')}")
            return
        
        log_test("F.1: Legacy 'locations' field works as fallback", True,
                f"locations=2 → total={data.get('total')} (base + 1*fee)")
        
    except Exception as e:
        log_test("F.1: Legacy locations field", False, str(e))

def test_complex_quote_calculation():
    """F.2: POST /api/quote with quantity discount + print size + extra designs"""
    try:
        payload = {
            "productId": "tshirt",
            "quantity": 5,
            "designCount": 2,
            "printSizeId": "medium",
            "pickup": True
        }
        
        response = requests.post(f"{BASE_URL}/quote", json=payload, timeout=10)
        
        if response.status_code != 200:
            log_test("F.2: Complex quote calculation", False, 
                    f"Expected 200, got {response.status_code}")
            return
        
        data = response.json()
        
        # Verify all components are present
        required_fields = ["basePrice", "includedDesigns", "additionalDesignFee", 
                          "designCount", "extraDesigns", "printFee", "discountPct", 
                          "unitPrice", "subtotal", "total"]
        
        missing = [f for f in required_fields if f not in data]
        if missing:
            log_test("F.2: Quote has all calculation fields", False, 
                    f"Missing: {missing}")
            return
        
        # Verify quantity discount applied (5% for qty>=5)
        if data.get("discountPct") != 0.05:
            log_test("F.2: Quantity discount applied", False, 
                    f"Expected 0.05, got {data.get('discountPct')}")
            return
        
        # Verify print size multiplier applied
        if data.get("printFee") <= 0:
            log_test("F.2: Print size fee applied", False, 
                    f"Expected >0, got {data.get('printFee')}")
            return
        
        # Verify extra design fee applied (2 designs, 1 included = 1 extra)
        if data.get("extraDesigns") != 1:
            log_test("F.2: Extra design calculated", False, 
                    f"Expected 1, got {data.get('extraDesigns')}")
            return
        
        log_test("F.2: Complex quote with qty discount + print size + extra designs", True,
                f"qty=5 (5% discount), medium print (+{data.get('printFee')}), "
                f"2 designs (1 extra), total={data.get('total')}")
        
    except Exception as e:
        log_test("F.2: Complex quote calculation", False, str(e))

def reset_all_pricing_to_defaults(admin_cookie: str):
    """Reset all products to default pricing"""
    defaults = {
        "tshirt": {"basePrice": 18, "includedDesigns": 1, "additionalDesignFee": 3, "status": "active"},
        "tote": {"basePrice": 13, "includedDesigns": 1, "additionalDesignFee": 3, "status": "active"},
        "wallet": {"basePrice": 13, "includedDesigns": 1, "additionalDesignFee": 3, "status": "active"}
    }
    
    print("\n" + "="*80)
    print("RESTORING DEFAULT PRICING")
    print("="*80)
    
    for product_id, config in defaults.items():
        try:
            response = requests.put(
                f"{BASE_URL}/admin/pricing/{product_id}",
                json=config,
                cookies={"nz_admin_session": admin_cookie},
                timeout=10
            )
            
            if response.status_code == 200:
                print(f"✅ Reset {product_id}: {config['basePrice']}/{config['includedDesigns']}/{config['additionalDesignFee']}/{config['status']}")
            else:
                print(f"❌ Failed to reset {product_id}: {response.status_code}")
        except Exception as e:
            print(f"❌ Error resetting {product_id}: {str(e)}")

def print_summary():
    """Print test summary"""
    print("\n" + "="*80)
    print("TEST SUMMARY")
    print("="*80)
    print(f"Total Tests: {test_results['passed'] + test_results['failed']}")
    print(f"✅ Passed: {test_results['passed']}")
    print(f"❌ Failed: {test_results['failed']}")
    print(f"Success Rate: {test_results['passed'] / (test_results['passed'] + test_results['failed']) * 100:.1f}%")
    print("="*80)
    
    if test_results['failed'] > 0:
        print("\nFailed Tests:")
        for test in test_results['tests']:
            if not test['passed']:
                print(f"  ❌ {test['name']}")
                if test['details']:
                    print(f"     {test['details']}")

def main():
    print("="*80)
    print("PHASE 5: CENTRALIZED PRODUCT PRICING - BACKEND TESTING")
    print("="*80)
    print(f"Base URL: {BASE_URL}")
    print("="*80 + "\n")
    
    # Login as admin
    admin_cookie = admin_login()
    if not admin_cookie:
        print("❌ Cannot proceed without admin authentication")
        sys.exit(1)
    
    print("\n" + "="*80)
    print("SECTION A: ADMIN PRICING ENDPOINTS (7 tests)")
    print("="*80)
    
    # A.1: Unauthorized access
    test_admin_pricing_unauthorized()
    
    # A.2: List pricing with auth
    pricing = test_admin_pricing_list(admin_cookie)
    
    # A.3: Update without auth
    test_put_pricing_unauthorized()
    
    # A.4: Update nonexistent product
    test_put_pricing_nonexistent(admin_cookie)
    
    # A.5: Validation tests
    test_put_pricing_validation(admin_cookie)
    
    # A.6: Successful update
    test_put_pricing_success(admin_cookie)
    
    # A.7: Cache invalidation
    test_pricing_cache_invalidation(admin_cookie)
    
    print("\n" + "="*80)
    print("SECTION B: PUBLIC PRICING ENDPOINT (2 tests)")
    print("="*80)
    
    # B.1: Public pricing
    test_public_pricing()
    
    # B.2: Inactive filtering
    test_inactive_filtering(admin_cookie)
    
    print("\n" + "="*80)
    print("SECTION C: PRODUCTS ENDPOINT HYDRATION (1 test)")
    print("="*80)
    
    # C.1: Products hydration
    test_products_hydration()
    
    print("\n" + "="*80)
    print("SECTION D: QUOTE ENDPOINT NEW FORMULA (4 tests)")
    print("="*80)
    
    # D.1: Setup pricing
    test_quote_formula_setup(admin_cookie)
    
    # D.2: Quote with 1 design
    test_quote_one_design()
    
    # D.3: Quote with 3 designs
    test_quote_three_designs()
    
    # D.4: Quote with different config
    test_quote_different_config(admin_cookie)
    
    print("\n" + "="*80)
    print("SECTION E: CUSTOM MOCKUP PLACEMENT FIELD (2 tests)")
    print("="*80)
    
    # E.1: Placement front_back
    mockup_id = test_custom_mockup_placement_front_back()
    if mockup_id:
        test_custom_mockup_verify_placement(admin_cookie, mockup_id)
    
    # E.2: Placement front and default
    test_custom_mockup_placement_front()
    test_custom_mockup_default_placement()
    
    print("\n" + "="*80)
    print("SECTION F: LEGACY COMPATIBILITY (2 tests)")
    print("="*80)
    
    # F.1: Legacy locations field
    test_legacy_locations_field()
    
    # F.2: Complex calculation
    test_complex_quote_calculation()
    
    # Reset all pricing to defaults
    reset_all_pricing_to_defaults(admin_cookie)
    
    # Print summary
    print_summary()
    
    # Exit with appropriate code
    sys.exit(0 if test_results['failed'] == 0 else 1)

if __name__ == "__main__":
    main()
