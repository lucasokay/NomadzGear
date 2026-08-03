#!/usr/bin/env python3
"""
Backend API Test Suite for Nomadz Gear - Phase 2 NEW FEATURES
Tests:
- Feature A: Quote Stripe "Pay Now Link" (POST /api/admin/quotes/:id/send-payment-link, GET /api/quote/verify)
- Feature B: Message Blast with guestEmails[] (POST /api/admin/notifications)
- Regression checks on adjacent endpoints
"""

import requests
import json
import time
from datetime import datetime

# Base URL from environment
BASE_URL = "https://nomadz-builder-phase.preview.emergentagent.com/api"

# Admin credentials
ADMIN_USERNAME = "nomadzgear"
ADMIN_PASSWORD = "Miray2026!"

# Test results tracking
test_results = []

def log_test(test_name, passed, details=""):
    """Log test result"""
    status = "✅ PASS" if passed else "❌ FAIL"
    result = f"{status}: {test_name}"
    if details:
        result += f"\n    Details: {details}"
    print(result)
    test_results.append({"test": test_name, "passed": passed, "details": details})

def admin_login():
    """Login as admin and return session"""
    session = requests.Session()
    response = session.post(
        f"{BASE_URL}/admin/login",
        json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD}
    )
    if response.status_code == 200:
        print(f"✅ Admin login successful")
        return session
    else:
        print(f"❌ Admin login failed: {response.status_code} - {response.text}")
        return None

def test_feature_a_quote_payment_link(session):
    """
    Test Feature A: Quote Stripe "Pay Now Link"
    - POST /api/admin/quotes/:id/send-payment-link
    - GET /api/quote/verify
    """
    print("\n" + "="*80)
    print("FEATURE A: Quote Stripe 'Pay Now Link'")
    print("="*80)
    
    # Step 1: Admin login (already done, verify cookie)
    try:
        response = session.get(f"{BASE_URL}/admin/me")
        log_test("Admin authentication verified", response.status_code == 200, 
                f"Status: {response.status_code}")
    except Exception as e:
        log_test("Admin authentication verified", False, str(e))
        return
    
    # Step 2: Create a quote with total > 0
    timestamp = int(time.time())
    quote_data = {
        "customerName": "Test PayLink Customer",
        "customerEmail": f"test-paylink+{timestamp}@nomadzgear.com",
        "customerPhone": "555-0123",
        "items": [
            {"name": "Test Shirt XL", "qty": 2, "price": 25}
        ],
        "totals": {
            "subtotal": 50,
            "discount": 0,
            "shipping": 6,
            "total": 56
        },
        "expiresAt": None,
        "note": "Test quote for payment link feature",
        "adminNote": "Internal test note",
        "attachments": [],
        "sendNow": False  # Don't send email during quote creation
    }
    
    try:
        response = session.post(f"{BASE_URL}/admin/quotes", json=quote_data)
        if response.status_code == 200:
            data = response.json()
            quote_id = data.get("quoteId")
            quote_code = data.get("quoteCode")
            log_test("Create quote with total > $0", True, 
                    f"Created quote {quote_code} (ID: {quote_id})")
        else:
            log_test("Create quote with total > $0", False, 
                    f"Status: {response.status_code}, Response: {response.text}")
            return
    except Exception as e:
        log_test("Create quote with total > $0", False, str(e))
        return
    
    # Step 3: Send payment link
    try:
        response = session.post(f"{BASE_URL}/admin/quotes/{quote_id}/send-payment-link")
        if response.status_code == 200:
            data = response.json()
            payment_link = data.get("paymentLink")
            email_status = data.get("emailStatus", {})
            returned_quote_code = data.get("quoteCode")
            
            # Verify response structure
            checks = []
            checks.append(("ok field is true", data.get("ok") == True))
            checks.append(("paymentLink starts with https://checkout.stripe.com/", 
                          payment_link and payment_link.startswith("https://checkout.stripe.com/")))
            checks.append(("emailStatus present", email_status is not None))
            checks.append(("quoteCode matches", returned_quote_code == quote_code))
            
            all_passed = all(check[1] for check in checks)
            details = f"Payment link: {payment_link[:50]}... | Email sent: {email_status.get('sent')} | " + \
                     " | ".join([f"{c[0]}: {c[1]}" for c in checks])
            log_test("Send payment link - response structure", all_passed, details)
        else:
            log_test("Send payment link - response structure", False, 
                    f"Status: {response.status_code}, Response: {response.text}")
            return
    except Exception as e:
        log_test("Send payment link - response structure", False, str(e))
        return
    
    # Step 4: Verify MongoDB updates by fetching the quote
    try:
        response = session.get(f"{BASE_URL}/admin/quotes")
        if response.status_code == 200:
            data = response.json()
            quotes = data.get("quotes", [])
            quote = next((q for q in quotes if q.get("id") == quote_id), None)
            
            if quote:
                checks = []
                checks.append(("status is 'link_sent'", quote.get("status") == "link_sent"))
                checks.append(("stripeSessionId is set", bool(quote.get("stripeSessionId"))))
                checks.append(("paymentLink is set", bool(quote.get("paymentLink"))))
                checks.append(("paymentLinkSentAt is set", bool(quote.get("paymentLinkSentAt"))))
                checks.append(("lastEmailStatus is set", bool(quote.get("lastEmailStatus"))))
                
                all_passed = all(check[1] for check in checks)
                details = " | ".join([f"{c[0]}: {c[1]}" for c in checks])
                log_test("MongoDB quote updated correctly", all_passed, details)
            else:
                log_test("MongoDB quote updated correctly", False, "Quote not found in list")
        else:
            log_test("MongoDB quote updated correctly", False, 
                    f"Status: {response.status_code}, Response: {response.text}")
    except Exception as e:
        log_test("MongoDB quote updated correctly", False, str(e))
    
    # Step 5: Negative test - non-existent quote ID
    try:
        response = session.post(f"{BASE_URL}/admin/quotes/nonexistent-fake-id-12345/send-payment-link")
        log_test("Send payment link - non-existent ID returns 404", 
                response.status_code == 404,
                f"Status: {response.status_code}")
    except Exception as e:
        log_test("Send payment link - non-existent ID returns 404", False, str(e))
    
    # Step 6: Negative test - without admin cookie
    try:
        no_auth_session = requests.Session()
        response = no_auth_session.post(f"{BASE_URL}/admin/quotes/{quote_id}/send-payment-link")
        log_test("Send payment link - without auth returns 401", 
                response.status_code == 401,
                f"Status: {response.status_code}")
    except Exception as e:
        log_test("Send payment link - without auth returns 401", False, str(e))
    
    # Step 7: Negative test - quote with total = 0
    try:
        zero_quote_data = {
            "customerName": "Zero Total Customer",
            "customerEmail": f"test-zero+{timestamp}@nomadzgear.com",
            "items": [{"name": "Free Item", "qty": 1, "price": 0}],
            "totals": {"subtotal": 0, "discount": 0, "shipping": 0, "total": 0},
            "sendNow": False
        }
        response = session.post(f"{BASE_URL}/admin/quotes", json=zero_quote_data)
        if response.status_code == 200:
            zero_quote_id = response.json().get("quoteId")
            response = session.post(f"{BASE_URL}/admin/quotes/{zero_quote_id}/send-payment-link")
            log_test("Send payment link - total=$0 returns 400", 
                    response.status_code == 400 and "must be > $0" in response.text.lower(),
                    f"Status: {response.status_code}, Message: {response.text[:100]}")
        else:
            log_test("Send payment link - total=$0 returns 400", False, 
                    f"Failed to create zero-total quote: {response.status_code}")
    except Exception as e:
        log_test("Send payment link - total=$0 returns 400", False, str(e))
    
    # Step 8: Test GET /api/quote/verify with invalid session_id
    try:
        no_auth_session = requests.Session()
        response = no_auth_session.get(f"{BASE_URL}/quote/verify?session_id=INVALID_SESSION_ID_12345")
        log_test("Quote verify - invalid session_id returns 400 (no crash)", 
                response.status_code == 400,
                f"Status: {response.status_code}")
    except Exception as e:
        log_test("Quote verify - invalid session_id returns 400 (no crash)", False, str(e))

def test_feature_b_message_blast_guest_emails(session):
    """
    Test Feature B: Message Blast with arbitrary guestEmails[]
    - POST /api/admin/notifications with guestEmails[]
    """
    print("\n" + "="*80)
    print("FEATURE B: Message Blast with guestEmails[]")
    print("="*80)
    
    timestamp = int(time.time())
    
    # Test 1: Send notification to guest emails (not in database)
    try:
        notification_data = {
            "title": "Test Blast to Guests",
            "message": "Hi from Nomadz Gear! This is a test message.",
            "sendEmail": False,  # Don't actually send emails to fake addresses
            "guestEmails": [
                f"never-existed-{timestamp}@example-fake.com",
                f"another-fake-{timestamp}@example-fake.com"
            ],
            "attachments": []
        }
        
        response = session.post(f"{BASE_URL}/admin/notifications", json=notification_data)
        if response.status_code == 200:
            data = response.json()
            delivered_notifications = data.get("deliveredNotifications", -1)
            
            # Guests have no customerId, so deliveredNotifications should be 0
            log_test("Message blast to guests - deliveredNotifications=0", 
                    delivered_notifications == 0,
                    f"deliveredNotifications: {delivered_notifications} (expected 0 for guests)")
        else:
            log_test("Message blast to guests - deliveredNotifications=0", False,
                    f"Status: {response.status_code}, Response: {response.text}")
    except Exception as e:
        log_test("Message blast to guests - deliveredNotifications=0", False, str(e))
    
    # Test 2: Verify MongoDB message_log has target.guests array
    try:
        # We need to check MongoDB directly or via an admin endpoint
        # Since we don't have direct MongoDB access, we'll verify the response structure
        # The previous test should have logged the message
        
        # Let's send another one with sendEmail=true to test email stats
        notification_data_with_email = {
            "title": "Test Blast with Email",
            "message": "Testing email delivery to guest addresses.",
            "sendEmail": True,  # Try to send (will likely fail for fake domains, but shouldn't crash)
            "guestEmails": [
                f"guest1-{timestamp}@example-fake.com",
                f"guest2-{timestamp}@example-fake.com"
            ],
            "attachments": [
                {
                    "url": "https://example.com/test.pdf",
                    "filename": "test.pdf",
                    "mime": "application/pdf",
                    "bytes": 1024
                }
            ]
        }
        
        response = session.post(f"{BASE_URL}/admin/notifications", json=notification_data_with_email)
        if response.status_code == 200:
            data = response.json()
            email_stats = data.get("emailStats", {})
            
            # Email delivery may fail (fake domains), but endpoint should not crash
            checks = []
            checks.append(("ok field is true", data.get("ok") == True))
            checks.append(("deliveredNotifications is 0 (guests)", data.get("deliveredNotifications") == 0))
            checks.append(("emailStats present", email_stats is not None))
            checks.append(("emailStats has sent/failed counts", 
                          "sent" in email_stats and "failed" in email_stats))
            
            all_passed = all(check[1] for check in checks)
            details = f"emailStats: {email_stats} | " + " | ".join([f"{c[0]}: {c[1]}" for c in checks])
            log_test("Message blast with attachments - response structure", all_passed, details)
        else:
            log_test("Message blast with attachments - response structure", False,
                    f"Status: {response.status_code}, Response: {response.text}")
    except Exception as e:
        log_test("Message blast with attachments - response structure", False, str(e))

def test_regression_adjacent_endpoints(session):
    """
    Test regression on adjacent endpoints
    - POST /api/admin/quotes (create)
    - GET /api/admin/quotes (list)
    - POST /api/admin/login
    """
    print("\n" + "="*80)
    print("REGRESSION SPOT-CHECK")
    print("="*80)
    
    # Test 1: POST /api/admin/quotes still works
    timestamp = int(time.time())
    try:
        quote_data = {
            "customerName": "Regression Test Customer",
            "customerEmail": f"regression-test+{timestamp}@nomadzgear.com",
            "items": [{"name": "Test Item", "qty": 1, "price": 20}],
            "totals": {"subtotal": 20, "discount": 0, "shipping": 5, "total": 25},
            "sendNow": False
        }
        response = session.post(f"{BASE_URL}/admin/quotes", json=quote_data)
        log_test("Regression - POST /api/admin/quotes works", 
                response.status_code == 200 and "quoteId" in response.json(),
                f"Status: {response.status_code}")
    except Exception as e:
        log_test("Regression - POST /api/admin/quotes works", False, str(e))
    
    # Test 2: GET /api/admin/quotes returns list
    try:
        response = session.get(f"{BASE_URL}/admin/quotes")
        if response.status_code == 200:
            data = response.json()
            quotes = data.get("quotes", [])
            log_test("Regression - GET /api/admin/quotes returns list", 
                    isinstance(quotes, list) and len(quotes) > 0,
                    f"Status: {response.status_code}, Quotes count: {len(quotes)}")
        else:
            log_test("Regression - GET /api/admin/quotes returns list", False,
                    f"Status: {response.status_code}")
    except Exception as e:
        log_test("Regression - GET /api/admin/quotes returns list", False, str(e))
    
    # Test 3: POST /api/admin/login still works (create new session)
    try:
        new_session = requests.Session()
        response = new_session.post(
            f"{BASE_URL}/admin/login",
            json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD}
        )
        log_test("Regression - POST /api/admin/login works", 
                response.status_code == 200 and response.json().get("ok") == True,
                f"Status: {response.status_code}")
    except Exception as e:
        log_test("Regression - POST /api/admin/login works", False, str(e))

def print_summary():
    """Print test summary"""
    print("\n" + "="*80)
    print("TEST SUMMARY")
    print("="*80)
    
    total = len(test_results)
    passed = sum(1 for r in test_results if r["passed"])
    failed = total - passed
    
    print(f"\nTotal Tests: {total}")
    print(f"✅ Passed: {passed}")
    print(f"❌ Failed: {failed}")
    print(f"Success Rate: {(passed/total*100):.1f}%")
    
    if failed > 0:
        print("\n❌ Failed Tests:")
        for r in test_results:
            if not r["passed"]:
                print(f"  - {r['test']}")
                if r["details"]:
                    print(f"    {r['details']}")
    
    print("\n" + "="*80)

def main():
    """Main test execution"""
    print("="*80)
    print("Nomadz Gear Backend API Tests - Phase 2 NEW FEATURES")
    print("="*80)
    print(f"Base URL: {BASE_URL}")
    print(f"Timestamp: {datetime.now().isoformat()}")
    print("="*80)
    
    # Admin login
    session = admin_login()
    if not session:
        print("❌ Cannot proceed without admin authentication")
        return
    
    # Run tests
    test_feature_a_quote_payment_link(session)
    test_feature_b_message_blast_guest_emails(session)
    test_regression_adjacent_endpoints(session)
    
    # Print summary
    print_summary()

if __name__ == "__main__":
    main()
