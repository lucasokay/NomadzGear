#!/usr/bin/env python3
"""
Backend API Tests for Nomadz Gear - Hoodie Waitlist Feature
Tests the new Phase 3 Hoodie Waitlist endpoints
"""

import requests
import json
import sys
from typing import Dict, Any

# Base URL from .env
BASE_URL = "https://gear-studio-3.preview.emergentagent.com/api"

# Admin credentials
ADMIN_USERNAME = "nomadzgear"
ADMIN_PASSWORD = "Miray2026!"

# Test results tracking
tests_passed = 0
tests_failed = 0
test_results = []

def log_test(name: str, passed: bool, details: str = ""):
    """Log test result"""
    global tests_passed, tests_failed
    if passed:
        tests_passed += 1
        print(f"✅ PASS: {name}")
        if details:
            print(f"   {details}")
    else:
        tests_failed += 1
        print(f"❌ FAIL: {name}")
        if details:
            print(f"   {details}")
    test_results.append({"name": name, "passed": passed, "details": details})

def admin_login(session: requests.Session) -> bool:
    """Login as admin and return success status"""
    try:
        resp = session.post(
            f"{BASE_URL}/admin/login",
            json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD},
            timeout=10
        )
        if resp.status_code == 200:
            data = resp.json()
            return data.get("ok") == True
        return False
    except Exception as e:
        print(f"Admin login error: {e}")
        return False

def test_hoodie_waitlist_public():
    """Test POST /api/hoodie-waitlist public endpoint"""
    print("\n" + "="*80)
    print("TEST SUITE: Hoodie Waitlist Public Endpoint")
    print("="*80)
    
    session = requests.Session()
    
    # Test 1: Valid new email
    print("\n[Test 1] POST /api/hoodie-waitlist - Valid new email")
    try:
        test_email = "test.hoodie.new@example.com"
        resp = session.post(
            f"{BASE_URL}/hoodie-waitlist",
            json={"email": test_email},
            timeout=10
        )
        data = resp.json()
        
        if resp.status_code == 200 and data.get("ok") == True and data.get("alreadyOnList") == False:
            log_test(
                "POST /hoodie-waitlist - Valid new email",
                True,
                f"Status: {resp.status_code}, Response: {json.dumps(data)}"
            )
        else:
            log_test(
                "POST /hoodie-waitlist - Valid new email",
                False,
                f"Expected 200 with ok:true, alreadyOnList:false. Got {resp.status_code}: {json.dumps(data)}"
            )
    except Exception as e:
        log_test("POST /hoodie-waitlist - Valid new email", False, f"Exception: {str(e)}")
    
    # Test 2: Same email again (duplicate check)
    print("\n[Test 2] POST /api/hoodie-waitlist - Duplicate email")
    try:
        resp = session.post(
            f"{BASE_URL}/hoodie-waitlist",
            json={"email": test_email},
            timeout=10
        )
        data = resp.json()
        
        if resp.status_code == 200 and data.get("ok") == True and data.get("alreadyOnList") == True:
            log_test(
                "POST /hoodie-waitlist - Duplicate email",
                True,
                f"Status: {resp.status_code}, alreadyOnList: {data.get('alreadyOnList')}"
            )
        else:
            log_test(
                "POST /hoodie-waitlist - Duplicate email",
                False,
                f"Expected 200 with ok:true, alreadyOnList:true. Got {resp.status_code}: {json.dumps(data)}"
            )
    except Exception as e:
        log_test("POST /hoodie-waitlist - Duplicate email", False, f"Exception: {str(e)}")
    
    # Test 3: Uppercase/trimmed variant of same email
    print("\n[Test 3] POST /api/hoodie-waitlist - Uppercase/trimmed variant")
    try:
        variant_email = "  Test.Hoodie.New@Example.COM  "
        resp = session.post(
            f"{BASE_URL}/hoodie-waitlist",
            json={"email": variant_email},
            timeout=10
        )
        data = resp.json()
        
        if resp.status_code == 200 and data.get("ok") == True and data.get("alreadyOnList") == True:
            log_test(
                "POST /hoodie-waitlist - Uppercase/trimmed variant",
                True,
                f"Status: {resp.status_code}, alreadyOnList: {data.get('alreadyOnList')} (correctly detected as duplicate)"
            )
        else:
            log_test(
                "POST /hoodie-waitlist - Uppercase/trimmed variant",
                False,
                f"Expected 200 with alreadyOnList:true. Got {resp.status_code}: {json.dumps(data)}"
            )
    except Exception as e:
        log_test("POST /hoodie-waitlist - Uppercase/trimmed variant", False, f"Exception: {str(e)}")
    
    # Test 4: Invalid email format
    print("\n[Test 4] POST /api/hoodie-waitlist - Invalid email")
    try:
        resp = session.post(
            f"{BASE_URL}/hoodie-waitlist",
            json={"email": "not-an-email"},
            timeout=10
        )
        data = resp.json()
        
        if resp.status_code == 400 and "error" in data:
            log_test(
                "POST /hoodie-waitlist - Invalid email",
                True,
                f"Status: {resp.status_code}, Error: {data.get('error')}"
            )
        else:
            log_test(
                "POST /hoodie-waitlist - Invalid email",
                False,
                f"Expected 400 with error message. Got {resp.status_code}: {json.dumps(data)}"
            )
    except Exception as e:
        log_test("POST /hoodie-waitlist - Invalid email", False, f"Exception: {str(e)}")
    
    # Test 5: Empty body
    print("\n[Test 5] POST /api/hoodie-waitlist - Empty body")
    try:
        resp = session.post(
            f"{BASE_URL}/hoodie-waitlist",
            json={},
            timeout=10
        )
        data = resp.json()
        
        if resp.status_code == 400 and "error" in data:
            log_test(
                "POST /hoodie-waitlist - Empty body",
                True,
                f"Status: {resp.status_code}, Error: {data.get('error')}"
            )
        else:
            log_test(
                "POST /hoodie-waitlist - Empty body",
                False,
                f"Expected 400 with error message. Got {resp.status_code}: {json.dumps(data)}"
            )
    except Exception as e:
        log_test("POST /hoodie-waitlist - Empty body", False, f"Exception: {str(e)}")
    
    # Test 6: Valid email with custom source
    print("\n[Test 6] POST /api/hoodie-waitlist - Valid email with custom source")
    try:
        test_email_2 = "test.hoodie.source@example.com"
        resp = session.post(
            f"{BASE_URL}/hoodie-waitlist",
            json={"email": test_email_2, "source": "footer"},
            timeout=10
        )
        data = resp.json()
        
        if resp.status_code == 200 and data.get("ok") == True and data.get("alreadyOnList") == False:
            log_test(
                "POST /hoodie-waitlist - Valid email with custom source",
                True,
                f"Status: {resp.status_code}, Response: {json.dumps(data)}"
            )
        else:
            log_test(
                "POST /hoodie-waitlist - Valid email with custom source",
                False,
                f"Expected 200 with ok:true, alreadyOnList:false. Got {resp.status_code}: {json.dumps(data)}"
            )
    except Exception as e:
        log_test("POST /hoodie-waitlist - Valid email with custom source", False, f"Exception: {str(e)}")

def test_hoodie_waitlist_admin():
    """Test admin endpoints for hoodie waitlist"""
    print("\n" + "="*80)
    print("TEST SUITE: Hoodie Waitlist Admin Endpoints")
    print("="*80)
    
    session = requests.Session()
    
    # Test 1: GET without admin auth (should fail)
    print("\n[Test 1] GET /api/admin/hoodie-waitlist - Without auth")
    try:
        resp = session.get(f"{BASE_URL}/admin/hoodie-waitlist", timeout=10)
        data = resp.json()
        
        if resp.status_code == 401:
            log_test(
                "GET /admin/hoodie-waitlist - Without auth",
                True,
                f"Status: {resp.status_code}, Error: {data.get('error')}"
            )
        else:
            log_test(
                "GET /admin/hoodie-waitlist - Without auth",
                False,
                f"Expected 401. Got {resp.status_code}: {json.dumps(data)}"
            )
    except Exception as e:
        log_test("GET /admin/hoodie-waitlist - Without auth", False, f"Exception: {str(e)}")
    
    # Login as admin
    print("\n[Admin Login] Logging in as admin...")
    if not admin_login(session):
        log_test("Admin login", False, "Failed to login as admin")
        return
    else:
        log_test("Admin login", True, "Successfully logged in as admin")
    
    # Test 2: GET with admin auth
    print("\n[Test 2] GET /api/admin/hoodie-waitlist - With admin auth")
    try:
        resp = session.get(f"{BASE_URL}/admin/hoodie-waitlist", timeout=10)
        data = resp.json()
        
        if resp.status_code == 200 and "entries" in data and "count" in data:
            entries = data.get("entries", [])
            count = data.get("count", 0)
            
            # Verify entries contain expected fields
            if entries and len(entries) > 0:
                first_entry = entries[0]
                has_required_fields = all(
                    field in first_entry 
                    for field in ["id", "email", "source", "createdAt"]
                )
                
                if has_required_fields:
                    log_test(
                        "GET /admin/hoodie-waitlist - With admin auth",
                        True,
                        f"Status: {resp.status_code}, Count: {count}, Entries: {len(entries)}, Sample: {json.dumps(first_entry)}"
                    )
                else:
                    log_test(
                        "GET /admin/hoodie-waitlist - With admin auth",
                        False,
                        f"Missing required fields in entry. Got: {json.dumps(first_entry)}"
                    )
            else:
                log_test(
                    "GET /admin/hoodie-waitlist - With admin auth",
                    True,
                    f"Status: {resp.status_code}, Count: {count}, Entries: {len(entries)} (empty list is valid)"
                )
        else:
            log_test(
                "GET /admin/hoodie-waitlist - With admin auth",
                False,
                f"Expected 200 with entries and count. Got {resp.status_code}: {json.dumps(data)}"
            )
    except Exception as e:
        log_test("GET /admin/hoodie-waitlist - With admin auth", False, f"Exception: {str(e)}")
    
    # Test 3: DELETE without admin auth (should fail)
    print("\n[Test 3] DELETE /api/admin/hoodie-waitlist/:id - Without auth")
    try:
        # Create a new session without auth
        no_auth_session = requests.Session()
        resp = no_auth_session.delete(
            f"{BASE_URL}/admin/hoodie-waitlist/fake-id-12345",
            timeout=10
        )
        data = resp.json()
        
        if resp.status_code == 401:
            log_test(
                "DELETE /admin/hoodie-waitlist/:id - Without auth",
                True,
                f"Status: {resp.status_code}, Error: {data.get('error')}"
            )
        else:
            log_test(
                "DELETE /admin/hoodie-waitlist/:id - Without auth",
                False,
                f"Expected 401. Got {resp.status_code}: {json.dumps(data)}"
            )
    except Exception as e:
        log_test("DELETE /admin/hoodie-waitlist/:id - Without auth", False, f"Exception: {str(e)}")
    
    # Test 4: DELETE with admin auth - get an actual ID first
    print("\n[Test 4] DELETE /api/admin/hoodie-waitlist/:id - With admin auth")
    try:
        # First, get the list to find an ID to delete
        resp = session.get(f"{BASE_URL}/admin/hoodie-waitlist", timeout=10)
        data = resp.json()
        
        if resp.status_code == 200 and data.get("entries"):
            entries = data.get("entries", [])
            if entries:
                # Get the ID of the first entry
                entry_id = entries[0].get("id")
                entry_email = entries[0].get("email")
                
                # Delete it
                del_resp = session.delete(
                    f"{BASE_URL}/admin/hoodie-waitlist/{entry_id}",
                    timeout=10
                )
                del_data = del_resp.json()
                
                if del_resp.status_code == 200 and del_data.get("ok") == True:
                    # Verify it's deleted by checking the list again
                    verify_resp = session.get(f"{BASE_URL}/admin/hoodie-waitlist", timeout=10)
                    verify_data = verify_resp.json()
                    
                    deleted_entries = [e for e in verify_data.get("entries", []) if e.get("id") == entry_id]
                    
                    if len(deleted_entries) == 0:
                        log_test(
                            "DELETE /admin/hoodie-waitlist/:id - With admin auth",
                            True,
                            f"Status: {del_resp.status_code}, Deleted entry: {entry_email}, Verified deletion"
                        )
                    else:
                        log_test(
                            "DELETE /admin/hoodie-waitlist/:id - With admin auth",
                            False,
                            f"Entry still exists after deletion: {entry_id}"
                        )
                else:
                    log_test(
                        "DELETE /admin/hoodie-waitlist/:id - With admin auth",
                        False,
                        f"Expected 200 with ok:true. Got {del_resp.status_code}: {json.dumps(del_data)}"
                    )
            else:
                log_test(
                    "DELETE /admin/hoodie-waitlist/:id - With admin auth",
                    True,
                    "No entries to delete (skipped test)"
                )
        else:
            log_test(
                "DELETE /admin/hoodie-waitlist/:id - With admin auth",
                False,
                f"Failed to get entries list. Got {resp.status_code}: {json.dumps(data)}"
            )
    except Exception as e:
        log_test("DELETE /admin/hoodie-waitlist/:id - With admin auth", False, f"Exception: {str(e)}")

def test_existing_endpoints():
    """Test that existing endpoints are not broken"""
    print("\n" + "="*80)
    print("TEST SUITE: Existing Endpoints (Regression Check)")
    print("="*80)
    
    session = requests.Session()
    
    # Test 1: GET /api/reviews
    print("\n[Test 1] GET /api/reviews - Public endpoint")
    try:
        resp = session.get(f"{BASE_URL}/reviews", timeout=10)
        data = resp.json()
        
        if resp.status_code == 200 and "reviews" in data:
            log_test(
                "GET /api/reviews",
                True,
                f"Status: {resp.status_code}, Reviews count: {len(data.get('reviews', []))}"
            )
        else:
            log_test(
                "GET /api/reviews",
                False,
                f"Expected 200 with reviews array. Got {resp.status_code}: {json.dumps(data)}"
            )
    except Exception as e:
        log_test("GET /api/reviews", False, f"Exception: {str(e)}")
    
    # Test 2: GET /api/products (using products instead of gallery as per the API)
    print("\n[Test 2] GET /api/products - Public endpoint")
    try:
        resp = session.get(f"{BASE_URL}/products", timeout=10)
        data = resp.json()
        
        if resp.status_code == 200 and "products" in data:
            log_test(
                "GET /api/products",
                True,
                f"Status: {resp.status_code}, Products: {list(data.get('products', {}).keys())}"
            )
        else:
            log_test(
                "GET /api/products",
                False,
                f"Expected 200 with products object. Got {resp.status_code}: {json.dumps(data)}"
            )
    except Exception as e:
        log_test("GET /api/products", False, f"Exception: {str(e)}")
    
    # Test 3: POST /api/admin/login
    print("\n[Test 3] POST /api/admin/login - Admin login")
    try:
        resp = session.post(
            f"{BASE_URL}/admin/login",
            json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD},
            timeout=10
        )
        data = resp.json()
        
        if resp.status_code == 200 and data.get("ok") == True:
            log_test(
                "POST /api/admin/login",
                True,
                f"Status: {resp.status_code}, User: {data.get('user', {}).get('u')}"
            )
        else:
            log_test(
                "POST /api/admin/login",
                False,
                f"Expected 200 with ok:true. Got {resp.status_code}: {json.dumps(data)}"
            )
    except Exception as e:
        log_test("POST /api/admin/login", False, f"Exception: {str(e)}")

def main():
    """Run all tests"""
    print("\n" + "="*80)
    print("BACKEND API TESTS - HOODIE WAITLIST FEATURE")
    print("="*80)
    print(f"Base URL: {BASE_URL}")
    print(f"Admin User: {ADMIN_USERNAME}")
    print("="*80)
    
    # Run test suites
    test_hoodie_waitlist_public()
    test_hoodie_waitlist_admin()
    test_existing_endpoints()
    
    # Print summary
    print("\n" + "="*80)
    print("TEST SUMMARY")
    print("="*80)
    print(f"Total Tests: {tests_passed + tests_failed}")
    print(f"✅ Passed: {tests_passed}")
    print(f"❌ Failed: {tests_failed}")
    print(f"Success Rate: {(tests_passed / (tests_passed + tests_failed) * 100):.1f}%")
    print("="*80)
    
    # Exit with appropriate code
    sys.exit(0 if tests_failed == 0 else 1)

if __name__ == "__main__":
    main()
