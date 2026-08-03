#!/usr/bin/env python3
"""
Phase 9 Closeout Round 2 Verification Test
Tests ONLY the changes in this round:
1. Sent tab (filters to outbound only via /api/admin/email/log?status=sent)
2. Forward composer (was decorative, now functional)
3. Delete/Archive buttons (were decorative, now functional)
4. Message Blast tab link (was pointing to /admin/marketing, now /admin/message-blast)
5. New page /admin/message-blast with segment selector + customer picker
6. Sidebar grouped into 8 sections
7. Stripe Tax root cause discovered (no active registrations)
"""

import requests
import json
import sys
import re

BASE_URL = "https://nomadz-builder-phase.preview.emergentagent.com"
ADMIN_USERNAME = "nomadzgear"
ADMIN_PASSWORD = "Miray2026!"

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

def check_no_secrets(response_text):
    """Check that no secrets are leaked in response"""
    secrets = ["STRIPE_SECRET_KEY", "SMTP_PASS", "IMAP_PASS", "whsec_", "sk_live_", "rk_live_"]
    for secret in secrets:
        if secret in response_text:
            return False, f"Secret leaked: {secret}"
    return True, ""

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
            print(f"❌ Admin login failed: {response.status_code}")
            return None
    except Exception as e:
        print(f"❌ Admin login error: {e}")
        return None

def test_admin_pages_load(admin_cookie):
    """Test A: New/existing admin pages load"""
    print("\n=== TEST A: Admin Pages Load ===")
    
    pages = [
        "/admin/messages",
        "/admin/message-blast",  # NEW
        "/admin/delivery-logs",
        "/admin/email-templates",
        "/admin/email-settings",
        "/admin/tax"
    ]
    
    for page in pages:
        try:
            # Test with auth cookie
            response = requests.get(
                f"{BASE_URL}{page}",
                cookies={"nz_admin_session": admin_cookie},
                timeout=10,
                allow_redirects=False
            )
            
            if response.status_code == 200:
                # Check for secrets
                no_secrets, secret_msg = check_no_secrets(response.text)
                if not no_secrets:
                    log_test(f"GET {page} (with auth)", False, f"Secret leaked: {secret_msg}")
                else:
                    log_test(f"GET {page} (with auth)", True, f"Status 200, no secrets leaked")
            else:
                log_test(f"GET {page} (with auth)", False, f"Expected 200, got {response.status_code}")
            
            # Test without auth cookie - should redirect
            response_no_auth = requests.get(
                f"{BASE_URL}{page}",
                timeout=10,
                allow_redirects=False
            )
            
            if response_no_auth.status_code == 307:
                log_test(f"GET {page} (without auth)", True, f"Correctly redirects with 307")
            else:
                log_test(f"GET {page} (without auth)", False, f"Expected 307 redirect, got {response_no_auth.status_code}")
                
        except Exception as e:
            log_test(f"GET {page}", False, f"Error: {e}")

def test_sent_tab_data_source(admin_cookie):
    """Test B: Sent tab data source"""
    print("\n=== TEST B: Sent Tab Data Source ===")
    
    try:
        response = requests.get(
            f"{BASE_URL}/api/admin/email/log?status=sent&limit=200",
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            
            # Check structure
            if "rows" not in data:
                log_test("GET /api/admin/email/log?status=sent", False, "Missing 'rows' in response")
                return
            
            rows = data["rows"]
            
            # Check all rows have status='sent'
            all_sent = all(row.get("status") == "sent" for row in rows)
            
            # Check required fields
            required_fields = ["recipient", "subject", "emailType", "providerMessageId", "createdAt"]
            has_required_fields = True
            missing_fields = []
            
            if rows:  # Only check if there are rows
                for field in required_fields:
                    if field not in rows[0]:
                        has_required_fields = False
                        missing_fields.append(field)
            
            if all_sent and (not rows or has_required_fields):
                log_test("GET /api/admin/email/log?status=sent", True, 
                        f"Status 200, {len(rows)} sent emails, all have status='sent' and required fields")
            else:
                details = []
                if not all_sent:
                    details.append("Not all rows have status='sent'")
                if not has_required_fields:
                    details.append(f"Missing fields: {missing_fields}")
                log_test("GET /api/admin/email/log?status=sent", False, ", ".join(details))
        else:
            log_test("GET /api/admin/email/log?status=sent", False, f"Expected 200, got {response.status_code}")
            
    except Exception as e:
        log_test("GET /api/admin/email/log?status=sent", False, f"Error: {e}")

def test_forward_email(admin_cookie):
    """Test C: Forward via /api/admin/email/send"""
    print("\n=== TEST C: Forward Email ===")
    
    try:
        response = requests.post(
            f"{BASE_URL}/api/admin/email/send",
            cookies={"nz_admin_session": admin_cookie},
            json={
                "to": "e1testinbox+forward@gmail.com",
                "subject": "Fwd: Test forward",
                "body": "Fwd body"
            },
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            
            if data.get("ok") and "messageId" in data:
                log_test("POST /api/admin/email/send (forward)", True, 
                        f"Status 200, ok=true, messageId={data['messageId']}")
                
                # Verify in email_delivery_log
                # Note: We can't directly query MongoDB, but we can check the response structure
            else:
                log_test("POST /api/admin/email/send (forward)", False, 
                        f"Missing ok=true or messageId in response: {data}")
        else:
            log_test("POST /api/admin/email/send (forward)", False, 
                    f"Expected 200, got {response.status_code}: {response.text}")
            
    except Exception as e:
        log_test("POST /api/admin/email/send (forward)", False, f"Error: {e}")

def test_delete_archive(admin_cookie):
    """Test D: Delete/Archive buttons"""
    print("\n=== TEST D: Delete/Archive ===")
    
    # First, create a thread by sending an outbound email
    test_email = "testarchive@nomadzgear.com"
    
    try:
        # Create thread
        response = requests.post(
            f"{BASE_URL}/api/admin/threads/{test_email}",
            cookies={"nz_admin_session": admin_cookie},
            json={
                "content": "Test message for archive",
                "sendEmailToo": False
            },
            timeout=10
        )
        
        if response.status_code == 200:
            log_test(f"POST /api/admin/threads/{test_email} (create)", True, "Thread created")
        else:
            log_test(f"POST /api/admin/threads/{test_email} (create)", False, 
                    f"Failed to create thread: {response.status_code}")
            return
        
        # Now archive it
        response = requests.patch(
            f"{BASE_URL}/api/admin/threads/{test_email}",
            cookies={"nz_admin_session": admin_cookie},
            json={"archived": True},
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            if data.get("ok"):
                log_test(f"PATCH /api/admin/threads/{test_email} (archive)", True, 
                        "Status 200, ok=true")
                
                # Verify thread is archived or not shown
                response = requests.get(
                    f"{BASE_URL}/api/admin/threads",
                    cookies={"nz_admin_session": admin_cookie},
                    timeout=10
                )
                
                if response.status_code == 200:
                    threads = response.json()
                    # Check if thread is not in list or has archived=true
                    thread_found = False
                    thread_archived = False
                    
                    for thread in threads:
                        if thread.get("customerEmail") == test_email:
                            thread_found = True
                            if thread.get("archived"):
                                thread_archived = True
                    
                    if not thread_found or thread_archived:
                        log_test("GET /api/admin/threads (verify archive)", True, 
                                "Thread not shown or marked as archived")
                    else:
                        log_test("GET /api/admin/threads (verify archive)", False, 
                                "Thread still shown without archived flag")
            else:
                log_test(f"PATCH /api/admin/threads/{test_email} (archive)", False, 
                        f"Missing ok=true in response: {data}")
        else:
            log_test(f"PATCH /api/admin/threads/{test_email} (archive)", False, 
                    f"Expected 200, got {response.status_code}")
            
    except Exception as e:
        log_test("Delete/Archive test", False, f"Error: {e}")

def test_message_blast_page(admin_cookie):
    """Test E: Message Blast page + endpoint"""
    print("\n=== TEST E: Message Blast Page ===")
    
    # Test page load
    try:
        response = requests.get(
            f"{BASE_URL}/admin/message-blast",
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code == 200:
            html = response.text
            required_strings = ["Message Blast", "Send Blast", "Recipient segment", "Safety filters"]
            all_present = all(s in html for s in required_strings)
            
            if all_present:
                log_test("GET /admin/message-blast (page)", True, 
                        "Status 200, contains required UI elements")
            else:
                missing = [s for s in required_strings if s not in html]
                log_test("GET /admin/message-blast (page)", False, 
                        f"Missing UI elements: {missing}")
        else:
            log_test("GET /admin/message-blast (page)", False, 
                    f"Expected 200, got {response.status_code}")
    except Exception as e:
        log_test("GET /admin/message-blast (page)", False, f"Error: {e}")
    
    # Test endpoint
    try:
        response = requests.post(
            f"{BASE_URL}/api/admin/messages/blast",
            cookies={"nz_admin_session": admin_cookie},
            json={
                "subject": "Test blast",
                "body": "Hi {customerFirstName}",
                "segment": "selected",
                "customerIds": ["nonexistent-id"]
            },
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            
            if data.get("ok") is not None:
                log_test("POST /api/admin/messages/blast", True, 
                        f"Status 200, ok={data.get('ok')}, sent={data.get('sent', 0)}, failed={data.get('failed', 0)}, skipped={data.get('skipped', 0)}, queued={data.get('queued', 0)}")
            else:
                log_test("POST /api/admin/messages/blast", False, 
                        f"Missing ok field in response: {data}")
        else:
            log_test("POST /api/admin/messages/blast", False, 
                    f"Expected 200, got {response.status_code}")
            
    except Exception as e:
        log_test("POST /api/admin/messages/blast", False, f"Error: {e}")

def test_multi_provider_smtp(admin_cookie):
    """Test F: Multi-provider SMTP delivery"""
    print("\n=== TEST F: Multi-Provider SMTP Delivery ===")
    
    providers = [
        ("Gmail", "e1testinbox+gmail@gmail.com"),
        ("Yahoo", "e1testinbox@yahoo.com"),
        ("Outlook", "e1testinbox@outlook.com"),
        ("iCloud", "e1testinbox@icloud.com"),
        ("Custom domain", "e1testinbox@nomadzgear.com"),
        (".org", "e1testinbox@archive.org"),
    ]
    
    for provider_name, email in providers:
        try:
            response = requests.post(
                f"{BASE_URL}/api/admin/email/send",
                cookies={"nz_admin_session": admin_cookie},
                json={
                    "to": email,
                    "subject": f"Test {provider_name}",
                    "body": f"Test body for {provider_name}"
                },
                timeout=10
            )
            
            if response.status_code == 200:
                data = response.json()
                
                if data.get("ok") and "messageId" in data:
                    log_test(f"POST /api/admin/email/send ({provider_name})", True, 
                            f"Status 200, ok=true, messageId={data['messageId']}")
                else:
                    log_test(f"POST /api/admin/email/send ({provider_name})", False, 
                            f"Missing ok=true or messageId: {data}")
            else:
                log_test(f"POST /api/admin/email/send ({provider_name})", False, 
                        f"Expected 200, got {response.status_code}")
                
        except Exception as e:
            log_test(f"POST /api/admin/email/send ({provider_name})", False, f"Error: {e}")
    
    # Test blocked domain
    try:
        response = requests.post(
            f"{BASE_URL}/api/admin/email/send",
            cookies={"nz_admin_session": admin_cookie},
            json={
                "to": "blocked@example.com",
                "subject": "Test blocked",
                "body": "Test body"
            },
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            
            if data.get("ok") == False and data.get("skipped") and "blocked_domain" in data.get("reason", ""):
                log_test("POST /api/admin/email/send (blocked domain)", True, 
                        f"Status 200, ok=false, skipped=true, reason=blocked_domain")
            else:
                log_test("POST /api/admin/email/send (blocked domain)", False, 
                        f"Expected ok=false, skipped=true, reason=blocked_domain, got: {data}")
        else:
            log_test("POST /api/admin/email/send (blocked domain)", False, 
                    f"Expected 200, got {response.status_code}")
            
    except Exception as e:
        log_test("POST /api/admin/email/send (blocked domain)", False, f"Error: {e}")

def test_stripe_tax_status(admin_cookie):
    """Test G: Stripe Tax registration status"""
    print("\n=== TEST G: Stripe Tax Registration Status ===")
    
    try:
        response = requests.get(
            f"{BASE_URL}/api/admin/tax/status",
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            
            # Check required fields
            required_fields = ["enabled", "mode", "registrations", "checkedAt"]
            has_all_fields = all(field in data for field in required_fields)
            
            if has_all_fields:
                # Check registrations structure
                registrations = data.get("registrations", {})
                has_configured = "configured" in registrations
                has_active = "active" in registrations
                has_all = "all" in registrations
                
                if has_configured and has_active and has_all:
                    log_test("GET /api/admin/tax/status", True, 
                            f"Status 200, enabled={data['enabled']}, mode={data['mode']}, registrations.configured={registrations['configured']}, registrations.active={len(registrations['active'])}, registrations.all={len(registrations['all'])}")
                else:
                    log_test("GET /api/admin/tax/status", False, 
                            f"Missing registrations fields: configured={has_configured}, active={has_active}, all={has_all}")
            else:
                missing = [f for f in required_fields if f not in data]
                log_test("GET /api/admin/tax/status", False, 
                        f"Missing required fields: {missing}")
        else:
            log_test("GET /api/admin/tax/status", False, 
                    f"Expected 200, got {response.status_code}")
            
    except Exception as e:
        log_test("GET /api/admin/tax/status", False, f"Error: {e}")

def test_regressions(admin_cookie):
    """Test H: Regressions — critical existing flows"""
    print("\n=== TEST H: Regressions ===")
    
    # Test shipping status
    try:
        response = requests.get(f"{BASE_URL}/api/shipping/status", timeout=10)
        
        if response.status_code == 200:
            log_test("GET /api/shipping/status", True, "Status 200")
        else:
            log_test("GET /api/shipping/status", False, f"Expected 200, got {response.status_code}")
    except Exception as e:
        log_test("GET /api/shipping/status", False, f"Error: {e}")
    
    # Test admin threads
    try:
        response = requests.get(
            f"{BASE_URL}/api/admin/threads",
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            if isinstance(data, list):
                log_test("GET /api/admin/threads", True, f"Status 200, {len(data)} threads")
            else:
                log_test("GET /api/admin/threads", False, "Response is not an array")
        else:
            log_test("GET /api/admin/threads", False, f"Expected 200, got {response.status_code}")
    except Exception as e:
        log_test("GET /api/admin/threads", False, f"Error: {e}")
    
    # Test email health
    try:
        response = requests.get(
            f"{BASE_URL}/api/admin/email/health",
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            
            if data.get("smtpAuthenticated") and data.get("deliveryMode") == "live":
                log_test("GET /api/admin/email/health", True, 
                        f"Status 200, smtpAuthenticated=true, deliveryMode=live")
            else:
                log_test("GET /api/admin/email/health", False, 
                        f"smtpAuthenticated={data.get('smtpAuthenticated')}, deliveryMode={data.get('deliveryMode')}")
        else:
            log_test("GET /api/admin/email/health", False, f"Expected 200, got {response.status_code}")
    except Exception as e:
        log_test("GET /api/admin/email/health", False, f"Error: {e}")
    
    # Test email templates
    try:
        response = requests.get(
            f"{BASE_URL}/api/admin/email/templates",
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            
            if isinstance(data, list) and len(data) >= 13:
                log_test("GET /api/admin/email/templates", True, 
                        f"Status 200, {len(data)} templates (≥13)")
            else:
                log_test("GET /api/admin/email/templates", False, 
                        f"Expected ≥13 templates, got {len(data) if isinstance(data, list) else 'not a list'}")
        else:
            log_test("GET /api/admin/email/templates", False, f"Expected 200, got {response.status_code}")
    except Exception as e:
        log_test("GET /api/admin/email/templates", False, f"Error: {e}")
    
    # Test email log
    try:
        response = requests.get(
            f"{BASE_URL}/api/admin/email/log?limit=10",
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            
            if "summary" in data and "rows" in data:
                log_test("GET /api/admin/email/log", True, 
                        f"Status 200, has summary and rows")
            else:
                log_test("GET /api/admin/email/log", False, 
                        "Missing summary or rows in response")
        else:
            log_test("GET /api/admin/email/log", False, f"Expected 200, got {response.status_code}")
    except Exception as e:
        log_test("GET /api/admin/email/log", False, f"Error: {e}")

def test_sidebar_navigation(admin_cookie):
    """Test I: Sidebar navigation (rendering only)"""
    print("\n=== TEST I: Sidebar Navigation ===")
    
    try:
        response = requests.get(
            f"{BASE_URL}/admin/dashboard",
            cookies={"nz_admin_session": admin_cookie},
            timeout=10
        )
        
        if response.status_code == 200:
            html = response.text
            
            # Check for 8 group headers
            group_headers = [
                "Main",
                "Sales & Orders",
                "Products",
                "Customers & Support",
                "Communications",
                "Marketing",
                "Shipping & Tax",
                "System"
            ]
            
            all_present = all(header in html for header in group_headers)
            
            if all_present:
                log_test("GET /admin/dashboard (sidebar)", True, 
                        "Status 200, all 8 group headers present")
            else:
                missing = [h for h in group_headers if h not in html]
                log_test("GET /admin/dashboard (sidebar)", False, 
                        f"Missing group headers: {missing}")
        else:
            log_test("GET /admin/dashboard (sidebar)", False, 
                    f"Expected 200, got {response.status_code}")
            
    except Exception as e:
        log_test("GET /admin/dashboard (sidebar)", False, f"Error: {e}")

def main():
    print("=" * 80)
    print("Phase 9 Closeout Round 2 Verification Test")
    print("=" * 80)
    
    # Login as admin
    admin_cookie = admin_login()
    if not admin_cookie:
        print("\n❌ Cannot proceed without admin authentication")
        sys.exit(1)
    
    # Run all tests
    test_admin_pages_load(admin_cookie)
    test_sent_tab_data_source(admin_cookie)
    test_forward_email(admin_cookie)
    test_delete_archive(admin_cookie)
    test_message_blast_page(admin_cookie)
    test_multi_provider_smtp(admin_cookie)
    test_stripe_tax_status(admin_cookie)
    test_regressions(admin_cookie)
    test_sidebar_navigation(admin_cookie)
    
    # Summary
    print("\n" + "=" * 80)
    print("TEST SUMMARY")
    print("=" * 80)
    print(f"Total tests: {tests_passed + tests_failed}")
    print(f"Passed: {tests_passed}")
    print(f"Failed: {tests_failed}")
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
