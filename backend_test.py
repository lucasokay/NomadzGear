#!/usr/bin/env python3
"""
Phase 9 Closeout Backend Testing
Tests the new webmail-style Inbox + Admin Communications endpoints
"""

import requests
import json
import sys
from urllib.parse import quote

BASE_URL = "http://localhost:3000"
API_URL = f"{BASE_URL}/api"

# Admin credentials
ADMIN_USERNAME = "nomadzgear"
ADMIN_PASSWORD = "Miray2026!"

# Test results tracking
tests_passed = 0
tests_failed = 0
test_results = []

def log_test(name, passed, details=""):
    global tests_passed, tests_failed
    if passed:
        tests_passed += 1
        print(f"✅ {name}")
    else:
        tests_failed += 1
        print(f"❌ {name}")
        if details:
            print(f"   Details: {details}")
    test_results.append({"name": name, "passed": passed, "details": details})

def admin_login():
    """Login as admin and return session cookie"""
    try:
        print("\n🔐 Logging in as admin...")
        response = requests.post(
            f"{API_URL}/admin/login",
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

def test_admin_messages_page(cookie):
    """Test 1: /admin/messages loads"""
    print("\n📧 Test 1: /admin/messages page loads")
    try:
        response = requests.get(
            f"{BASE_URL}/admin/messages",
            cookies={"nz_admin_session": cookie},
            timeout=10
        )
        if response.status_code == 200:
            html = response.text
            if "Communications" in html and "Inbox" in html and "Hostinger IMAP" in html:
                log_test("Test 1: /admin/messages loads with correct content", True)
            else:
                log_test("Test 1: /admin/messages loads", False, "Missing expected content (Communications, Inbox, or Hostinger IMAP)")
        else:
            log_test("Test 1: /admin/messages loads", False, f"Status {response.status_code}")
    except Exception as e:
        log_test("Test 1: /admin/messages loads", False, str(e))

def test_admin_threads(cookie):
    """Test 2: /api/admin/threads works"""
    print("\n📧 Test 2: /api/admin/threads endpoint")
    try:
        response = requests.get(
            f"{API_URL}/admin/threads",
            cookies={"nz_admin_session": cookie},
            timeout=10
        )
        if response.status_code == 200:
            data = response.json()
            if "threads" in data and isinstance(data["threads"], list):
                thread_count = len(data["threads"])
                if thread_count >= 20:
                    # Check structure of first thread
                    if thread_count > 0:
                        thread = data["threads"][0]
                        required_fields = ["email", "name", "lastAt", "lastSubject", "lastBody", "unread", "count"]
                        missing = [f for f in required_fields if f not in thread]
                        if not missing:
                            log_test(f"Test 2: /api/admin/threads returns {thread_count} threads with correct structure", True)
                        else:
                            log_test("Test 2: /api/admin/threads", False, f"Missing fields: {missing}")
                    else:
                        log_test("Test 2: /api/admin/threads", True, f"Returns {thread_count} threads")
                else:
                    log_test("Test 2: /api/admin/threads", False, f"Expected at least 20 threads, got {thread_count}")
            else:
                log_test("Test 2: /api/admin/threads", False, "Missing 'threads' array in response")
        else:
            log_test("Test 2: /api/admin/threads", False, f"Status {response.status_code}")
    except Exception as e:
        log_test("Test 2: /api/admin/threads", False, str(e))

def test_thread_detail(cookie):
    """Test 3: Thread detail"""
    print("\n📧 Test 3: Thread detail endpoint")
    try:
        # First get the threads to find a valid email
        response = requests.get(
            f"{API_URL}/admin/threads",
            cookies={"nz_admin_session": cookie},
            timeout=10
        )
        if response.status_code == 200:
            data = response.json()
            threads = data.get("threads", [])
            if threads:
                # Use testcustomer.phase9@gmail.com if available, otherwise first thread
                test_email = "testcustomer.phase9@gmail.com"
                if not any(t.get("email") == test_email for t in threads):
                    test_email = threads[0].get("email")
                
                # Get thread detail
                encoded_email = quote(test_email)
                response = requests.get(
                    f"{API_URL}/admin/threads/{encoded_email}",
                    cookies={"nz_admin_session": cookie},
                    timeout=10
                )
                if response.status_code == 200:
                    data = response.json()
                    if "messages" in data and isinstance(data["messages"], list):
                        msg_count = len(data["messages"])
                        if msg_count >= 1:
                            # Check for both inbound and outbound if available
                            directions = [m.get("direction") for m in data["messages"]]
                            log_test(f"Test 3: Thread detail for {test_email} returns {msg_count} messages", True)
                        else:
                            log_test("Test 3: Thread detail", False, "No messages in thread")
                    else:
                        log_test("Test 3: Thread detail", False, "Missing 'messages' array")
                else:
                    log_test("Test 3: Thread detail", False, f"Status {response.status_code}")
            else:
                log_test("Test 3: Thread detail", False, "No threads available to test")
        else:
            log_test("Test 3: Thread detail", False, f"Failed to get threads: {response.status_code}")
    except Exception as e:
        log_test("Test 3: Thread detail", False, str(e))

def test_send_reply(cookie):
    """Test 4: Send reply via SMTP"""
    print("\n📧 Test 4: Send reply via SMTP")
    try:
        # Use testcustomer.phase9@gmail.com
        test_email = "testcustomer.phase9@gmail.com"
        encoded_email = quote(test_email)
        
        response = requests.post(
            f"{API_URL}/admin/threads/{encoded_email}",
            cookies={"nz_admin_session": cookie},
            json={
                "subject": "Re: Phase 9 verification",
                "body": "This is a verification reply from the automated test."
            },
            timeout=15
        )
        if response.status_code == 200:
            data = response.json()
            if data.get("ok") and "message" in data:
                message = data["message"]
                if message.get("direction") == "outbound" and message.get("deliveryStatus") == "sent":
                    if "outMessageId" in message:
                        log_test("Test 4: Send reply via SMTP", True, f"Message sent with ID: {message.get('outMessageId')}")
                    else:
                        log_test("Test 4: Send reply via SMTP", True, "Message sent successfully")
                else:
                    log_test("Test 4: Send reply via SMTP", False, f"Unexpected message status: {message}")
            else:
                log_test("Test 4: Send reply via SMTP", False, f"Unexpected response: {data}")
        else:
            log_test("Test 4: Send reply via SMTP", False, f"Status {response.status_code}: {response.text[:200]}")
    except Exception as e:
        log_test("Test 4: Send reply via SMTP", False, str(e))

def test_templates_seeded(cookie):
    """Test 5: Templates API - seeded system templates"""
    print("\n📧 Test 5: Email templates - seeded system templates")
    try:
        response = requests.get(
            f"{API_URL}/admin/email/templates",
            cookies={"nz_admin_session": cookie},
            timeout=10
        )
        if response.status_code == 200:
            data = response.json()
            if "templates" in data and "allowedVariables" in data:
                templates = data["templates"]
                allowed_vars = data["allowedVariables"]
                
                # Check for required system templates
                required_templates = [
                    "order_confirmation", "manual_payment", "payment_received",
                    "in_production", "ready_for_pickup", "shipped", "delivered",
                    "picked_up", "review_request", "refund", "thank_you",
                    "general_reply", "message_blast"
                ]
                template_keys = [t.get("key") for t in templates if t.get("system")]
                missing_templates = [t for t in required_templates if t not in template_keys]
                
                # Check for required variables (using {{}} format)
                required_vars = [
                    "{{customerFirstName}}", "{{orderCode}}", "{{orderTotal}}",
                    "{{trackingNumber}}", "{{trackingUrl}}", "{{reviewUrl}}", "{{pickupInstructions}}"
                ]
                missing_vars = [v for v in required_vars if v not in allowed_vars]
                
                if not missing_templates and not missing_vars:
                    log_test(f"Test 5: Templates seeded correctly ({len(templates)} templates, {len(allowed_vars)} variables)", True)
                else:
                    details = []
                    if missing_templates:
                        details.append(f"Missing templates: {missing_templates}")
                    if missing_vars:
                        details.append(f"Missing variables: {missing_vars}")
                    log_test("Test 5: Templates seeded", False, "; ".join(details))
            else:
                log_test("Test 5: Templates seeded", False, "Missing 'templates' or 'allowedVariables' in response")
        else:
            log_test("Test 5: Templates seeded", False, f"Status {response.status_code}")
    except Exception as e:
        log_test("Test 5: Templates seeded", False, str(e))

def test_templates_crud(cookie):
    """Test 6: Templates CRUD"""
    print("\n📧 Test 6: Templates CRUD operations")
    template_id = None
    
    # Test POST - Create custom template
    try:
        response = requests.post(
            f"{API_URL}/admin/email/templates",
            cookies={"nz_admin_session": cookie},
            json={
                "name": "Phase 9 Test Template",
                "subject": "Hi",
                "body": "<p>Test</p>"
            },
            timeout=10
        )
        if response.status_code == 200:
            data = response.json()
            if "id" in data:
                template_id = data["id"]
                log_test("Test 6a: Create custom template", True, f"Created template {template_id}")
            else:
                log_test("Test 6a: Create custom template", False, "No ID in response")
                return
        else:
            log_test("Test 6a: Create custom template", False, f"Status {response.status_code}")
            return
    except Exception as e:
        log_test("Test 6a: Create custom template", False, str(e))
        return
    
    # Test PUT - Update template
    try:
        response = requests.put(
            f"{API_URL}/admin/email/templates/{template_id}",
            cookies={"nz_admin_session": cookie},
            json={"name": "Updated"},
            timeout=10
        )
        if response.status_code == 200:
            log_test("Test 6b: Update template", True)
        else:
            log_test("Test 6b: Update template", False, f"Status {response.status_code}")
    except Exception as e:
        log_test("Test 6b: Update template", False, str(e))
    
    # Test DELETE - Delete custom template
    try:
        response = requests.delete(
            f"{API_URL}/admin/email/templates/{template_id}",
            cookies={"nz_admin_session": cookie},
            timeout=10
        )
        if response.status_code == 200:
            log_test("Test 6c: Delete custom template", True)
        else:
            log_test("Test 6c: Delete custom template", False, f"Status {response.status_code}")
    except Exception as e:
        log_test("Test 6c: Delete custom template", False, str(e))
    
    # Test DELETE system template - should fail
    try:
        # First get a system template ID
        response = requests.get(
            f"{API_URL}/admin/email/templates",
            cookies={"nz_admin_session": cookie},
            timeout=10
        )
        if response.status_code == 200:
            data = response.json()
            system_templates = [t for t in data.get("templates", []) if t.get("system") and t.get("key") == "order_confirmation"]
            if system_templates:
                system_id = system_templates[0].get("id")
                response = requests.delete(
                    f"{API_URL}/admin/email/templates/{system_id}",
                    cookies={"nz_admin_session": cookie},
                    timeout=10
                )
                if response.status_code == 400:
                    data = response.json()
                    if "cannot be deleted" in data.get("error", "").lower():
                        log_test("Test 6d: System template delete protection", True)
                    else:
                        log_test("Test 6d: System template delete protection", False, f"Wrong error: {data.get('error')}")
                else:
                    log_test("Test 6d: System template delete protection", False, f"Expected 400, got {response.status_code}")
            else:
                log_test("Test 6d: System template delete protection", False, "No system template found")
        else:
            log_test("Test 6d: System template delete protection", False, "Failed to get templates")
    except Exception as e:
        log_test("Test 6d: System template delete protection", False, str(e))

def test_drafts_crud(cookie):
    """Test 7: Drafts CRUD"""
    print("\n📧 Test 7: Drafts CRUD operations")
    draft_id = None
    
    # Test POST - Create draft
    try:
        response = requests.post(
            f"{API_URL}/admin/email/drafts",
            cookies={"nz_admin_session": cookie},
            json={
                "to": "someone@gmail.com",
                "subject": "Draft test",
                "body": "Draft body"
            },
            timeout=10
        )
        if response.status_code == 200:
            data = response.json()
            if "id" in data:
                draft_id = data["id"]
                log_test("Test 7a: Create draft", True, f"Created draft {draft_id}")
            else:
                log_test("Test 7a: Create draft", False, "No ID in response")
                return
        else:
            log_test("Test 7a: Create draft", False, f"Status {response.status_code}")
            return
    except Exception as e:
        log_test("Test 7a: Create draft", False, str(e))
        return
    
    # Test GET - List drafts
    try:
        response = requests.get(
            f"{API_URL}/admin/email/drafts",
            cookies={"nz_admin_session": cookie},
            timeout=10
        )
        if response.status_code == 200:
            data = response.json()
            if "drafts" in data and isinstance(data["drafts"], list):
                found = any(d.get("id") == draft_id for d in data["drafts"])
                if found:
                    log_test("Test 7b: List drafts", True)
                else:
                    log_test("Test 7b: List drafts", False, "Created draft not found in list")
            else:
                log_test("Test 7b: List drafts", False, "Missing 'drafts' array")
        else:
            log_test("Test 7b: List drafts", False, f"Status {response.status_code}")
    except Exception as e:
        log_test("Test 7b: List drafts", False, str(e))
    
    # Test POST - Update draft (upsert)
    try:
        response = requests.post(
            f"{API_URL}/admin/email/drafts",
            cookies={"nz_admin_session": cookie},
            json={
                "id": draft_id,
                "to": "changed@gmail.com",
                "subject": "Draft test",
                "body": "Draft body"
            },
            timeout=10
        )
        if response.status_code == 200:
            # Verify update
            response = requests.get(
                f"{API_URL}/admin/email/drafts",
                cookies={"nz_admin_session": cookie},
                timeout=10
            )
            if response.status_code == 200:
                data = response.json()
                draft = next((d for d in data.get("drafts", []) if d.get("id") == draft_id), None)
                if draft and draft.get("to") == "changed@gmail.com":
                    log_test("Test 7c: Update draft", True)
                else:
                    log_test("Test 7c: Update draft", False, "Draft not updated")
            else:
                log_test("Test 7c: Update draft", False, "Failed to verify update")
        else:
            log_test("Test 7c: Update draft", False, f"Status {response.status_code}")
    except Exception as e:
        log_test("Test 7c: Update draft", False, str(e))
    
    # Test DELETE - Delete draft
    try:
        response = requests.delete(
            f"{API_URL}/admin/email/drafts/{draft_id}",
            cookies={"nz_admin_session": cookie},
            timeout=10
        )
        if response.status_code == 200:
            log_test("Test 7d: Delete draft", True)
        else:
            log_test("Test 7d: Delete draft", False, f"Status {response.status_code}")
    except Exception as e:
        log_test("Test 7d: Delete draft", False, str(e))

def test_message_blast(cookie):
    """Test 8: Message Blast - placeholder + unsubscribe filter"""
    print("\n📧 Test 8: Message Blast with filters")
    
    # KNOWN BUG: escapeHtml is not defined in route.js line 3390
    # This test is skipped until the bug is fixed
    log_test("Test 8: Message blast (SKIPPED - escapeHtml bug)", False, "BUG: escapeHtml is not defined at line 3390 in route.js. Function exists in lib/mailer.js but not exported/imported.")

def test_unsubscribe_flow(cookie):
    """Test 9: Unsubscribe end-to-end"""
    print("\n📧 Test 9: Unsubscribe flow")
    
    try:
        from pymongo import MongoClient
        from uuid import uuid4
        import hmac
        import hashlib
        import json as json_lib
        import base64
        
        # Generate unsubscribe token
        test_email = "phase9-unsub@nomadzgear.com"
        secret = "nz_jwt_prod_2026_a7f3d1e9c4b8e5f2d6a0c1b3e5f7a9b2"  # ADMIN_JWT_SECRET from .env
        
        payload = {
            "email": test_email,
            "kind": "unsubscribe"
        }
        payload_str = json_lib.dumps(payload, separators=(',', ':'))
        payload_b64 = base64.urlsafe_b64encode(payload_str.encode()).decode().rstrip('=')
        signature = hmac.new(secret.encode(), payload_b64.encode(), hashlib.sha256).hexdigest()
        token = f"{payload_b64}.{signature}"
        
        # Test unsubscribe
        response = requests.get(
            f"{API_URL}/unsubscribe?token={token}",
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            if data.get("ok") and data.get("email") == test_email:
                log_test("Test 9a: Unsubscribe endpoint", True, f"Unsubscribed {test_email}")
                
                # Verify in database
                client = MongoClient("mongodb://localhost:27017")
                db = client["nomadz_gear"]
                unsub = db.email_unsubscribes.find_one({"email": test_email})
                
                if unsub:
                    log_test("Test 9b: Unsubscribe recorded in DB", True)
                    
                    # Test that next blast skips this email
                    # First insert customer with this email
                    db.customers.insert_one({
                        "id": str(uuid4()),
                        "email": test_email,
                        "name": "Unsub Test",
                        "marketingConsent": True,
                        "createdAt": "2024-01-01T00:00:00.000Z"
                    })
                    
                    # Send blast
                    response = requests.post(
                        f"{API_URL}/admin/messages/blast",
                        cookies={"nz_admin_session": cookie},
                        json={
                            "subject": "Test after unsubscribe",
                            "body": "This should be skipped",
                            "segment": "subscribed"
                        },
                        timeout=30
                    )
                    
                    if response.status_code == 200:
                        data = response.json()
                        skipped_reasons = data.get("skippedReasons", {})
                        unsubscribed_count = skipped_reasons.get("unsubscribed", 0)
                        
                        if unsubscribed_count > 0:
                            log_test("Test 9c: Blast skips unsubscribed email", True)
                        else:
                            log_test("Test 9c: Blast skips unsubscribed email", False, f"Expected unsubscribed in skippedReasons, got: {skipped_reasons}")
                    else:
                        log_test("Test 9c: Blast skips unsubscribed email", False, f"Blast failed: {response.status_code}")
                    
                    # Cleanup
                    db.customers.delete_one({"email": test_email})
                    db.email_unsubscribes.delete_one({"email": test_email})
                else:
                    log_test("Test 9b: Unsubscribe recorded in DB", False, "Not found in email_unsubscribes")
            else:
                log_test("Test 9a: Unsubscribe endpoint", False, f"Unexpected response: {data}")
        else:
            log_test("Test 9a: Unsubscribe endpoint", False, f"Status {response.status_code}")
    except Exception as e:
        log_test("Test 9: Unsubscribe flow", False, str(e))

def test_unauth_endpoints():
    """Test 10: Admin email endpoints unauth = 401"""
    print("\n📧 Test 10: Unauthorized access returns 401")
    
    endpoints = [
        "/admin/threads",
        "/admin/email/templates",
        "/admin/messages/blast",
        "/admin/email/unsubscribes"
    ]
    
    all_passed = True
    for endpoint in endpoints:
        try:
            if endpoint == "/admin/messages/blast":
                response = requests.post(f"{API_URL}{endpoint}", json={}, timeout=10)
            else:
                response = requests.get(f"{API_URL}{endpoint}", timeout=10)
            
            if response.status_code == 401:
                print(f"   ✅ {endpoint} → 401")
            else:
                print(f"   ❌ {endpoint} → {response.status_code} (expected 401)")
                all_passed = False
        except Exception as e:
            print(f"   ❌ {endpoint} → Error: {str(e)}")
            all_passed = False
    
    log_test("Test 10: Unauth endpoints return 401", all_passed)

def test_unauth_pages():
    """Test 11: All new admin pages redirect to login when unauth"""
    print("\n📧 Test 11: Unauthorized page access redirects to login")
    
    pages = [
        "/admin/delivery-logs",
        "/admin/email-templates",
        "/admin/email-settings"
    ]
    
    all_passed = True
    for page in pages:
        try:
            response = requests.get(f"{BASE_URL}{page}", allow_redirects=False, timeout=10)
            
            if response.status_code == 307:
                location = response.headers.get("Location", "")
                if "/admin/login" in location:
                    print(f"   ✅ {page} → 307 redirect to login")
                else:
                    print(f"   ❌ {page} → 307 but wrong location: {location}")
                    all_passed = False
            else:
                print(f"   ❌ {page} → {response.status_code} (expected 307)")
                all_passed = False
        except Exception as e:
            print(f"   ❌ {page} → Error: {str(e)}")
            all_passed = False
    
    log_test("Test 11: Unauth pages redirect to login", all_passed)

def test_regression(cookie):
    """Test 12: Regression - critical existing flows unchanged"""
    print("\n📧 Test 12: Regression tests")
    
    # Test shipping/status
    try:
        response = requests.get(f"{API_URL}/shipping/status", timeout=10)
        if response.status_code == 200:
            log_test("Test 12a: GET /shipping/status", True)
        else:
            log_test("Test 12a: GET /shipping/status", False, f"Status {response.status_code}")
    except Exception as e:
        log_test("Test 12a: GET /shipping/status", False, str(e))
    
    # Test tax/preview
    try:
        response = requests.post(
            f"{API_URL}/tax/preview",
            json={
                "items": [{
                    "productId": "tshirt",
                    "quantity": 1,
                    "printSize": "medium",
                    "designCount": 1,
                    "locations": 1,
                    "colorId": "black",
                    "size": "M",
                    "productName": "T-Shirt"
                }],
                "address": {
                    "street1": "123 Main St",
                    "city": "St Louis",
                    "state": "MO",
                    "zip": "63101",
                    "country": "US"
                },
                "pickup": False
            },
            timeout=15
        )
        if response.status_code == 200:
            data = response.json()
            if data.get("ok") and data.get("ready") and "calculationId" in data:
                log_test("Test 12b: POST /tax/preview", True, f"calculationId: {data.get('calculationId')}")
            else:
                log_test("Test 12b: POST /tax/preview", False, f"Unexpected response: {data}")
        else:
            log_test("Test 12b: POST /tax/preview", False, f"Status {response.status_code}")
    except Exception as e:
        log_test("Test 12b: POST /tax/preview", False, str(e))
    
    # Test admin/orders
    try:
        response = requests.get(
            f"{API_URL}/admin/orders",
            cookies={"nz_admin_session": cookie},
            timeout=10
        )
        if response.status_code == 200:
            data = response.json()
            if "orders" in data and isinstance(data["orders"], list):
                log_test("Test 12c: GET /admin/orders", True, f"{len(data['orders'])} orders")
            else:
                log_test("Test 12c: GET /admin/orders", False, "Missing 'orders' array")
        else:
            log_test("Test 12c: GET /admin/orders", False, f"Status {response.status_code}")
    except Exception as e:
        log_test("Test 12c: GET /admin/orders", False, str(e))

def main():
    print("=" * 80)
    print("PHASE 9 CLOSEOUT - BACKEND TESTING")
    print("Testing webmail-style Inbox + Admin Communications endpoints")
    print("=" * 80)
    
    # Login as admin
    cookie = admin_login()
    if not cookie:
        print("\n❌ FATAL: Could not login as admin. Aborting tests.")
        sys.exit(1)
    
    # Run all tests
    test_admin_messages_page(cookie)
    test_admin_threads(cookie)
    test_thread_detail(cookie)
    test_send_reply(cookie)
    test_templates_seeded(cookie)
    test_templates_crud(cookie)
    test_drafts_crud(cookie)
    test_message_blast(cookie)
    test_unsubscribe_flow(cookie)
    test_unauth_endpoints()
    test_unauth_pages()
    test_regression(cookie)
    
    # Summary
    print("\n" + "=" * 80)
    print("TEST SUMMARY")
    print("=" * 80)
    print(f"✅ Passed: {tests_passed}")
    print(f"❌ Failed: {tests_failed}")
    print(f"📊 Total: {tests_passed + tests_failed}")
    print(f"📈 Success Rate: {(tests_passed / (tests_passed + tests_failed) * 100):.1f}%")
    print("=" * 80)
    
    if tests_failed > 0:
        print("\n❌ FAILED TESTS:")
        for result in test_results:
            if not result["passed"]:
                print(f"   - {result['name']}")
                if result["details"]:
                    print(f"     {result['details']}")
    
    sys.exit(0 if tests_failed == 0 else 1)

if __name__ == "__main__":
    main()
