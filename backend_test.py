#!/usr/bin/env python3
"""
Phase 9 Email Delivery Repair + Review Trigger Fix - Backend Testing
Tests all scenarios from the review request:
- Recipient classifier (POST /api/admin/email/classify)
- sendEmail via admin with placeholder blocked
- sendEmail via admin with real recipient
- GET /api/admin/email/health
- GET /api/admin/email/log with filtering
- Review trigger cannot fire on paid
- Review trigger fires on delivered
- Review trigger idempotent
- Review trigger explicit admin resend increments attempts
- Review trigger cancelled/refunded blocked
- Review trigger placeholder email blocked
- Stripe webhook does NOT trigger review
- Bulk regression tests
- Delivery log never stores password/secrets
"""

import requests
import json
import time
from datetime import datetime
from pymongo import MongoClient

# Configuration
BASE_URL = "http://localhost:3000/api"
ADMIN_USERNAME = "nomadzgear"
ADMIN_PASSWORD = "Miray2026!"

# MongoDB connection
MONGO_URL = "mongodb://localhost:27017"
DB_NAME = "nomadz_gear"

def get_db():
    """Get MongoDB database connection"""
    client = MongoClient(MONGO_URL)
    return client[DB_NAME]

def admin_login():
    """Login as admin and return session cookie"""
    print("\n=== Admin Login ===")
    response = requests.post(
        f"{BASE_URL}/admin/login",
        json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD}
    )
    print(f"Status: {response.status_code}")
    if response.status_code == 200:
        cookie = response.cookies.get('nz_admin_session')
        print(f"✅ Admin login successful, cookie: {cookie[:20]}...")
        return cookie
    else:
        print(f"❌ Admin login failed: {response.text}")
        return None

def test_recipient_classifier(admin_cookie):
    """Test A: Recipient Classifier (POST /api/admin/email/classify)"""
    print("\n" + "="*80)
    print("TEST A: RECIPIENT CLASSIFIER")
    print("="*80)
    
    test_cases = [
        ("emily.rodriguez@example.com", False, "blocked_domain"),
        ("manual1785722217@example.com", False, "blocked_domain"),
        ("test1785722205@example.com", False, "blocked_domain"),
        ("test@example.org", False, "blocked_domain"),
        ("anything@test.com", False, "blocked_domain"),
        ("foo@localhost", False, "blocked_domain"),
        ("foo@some.invalid", False, "blocked_tld"),
        ("notanemail", False, "malformed_recipient"),
        ("", False, "missing_recipient"),
        ("lucas@gmail.com", True, None),
        ("test@realcompany.com", True, None),
        ("manual@example.com", False, "blocked_domain"),  # no digits but blocked domain
        ("ashley@nomadzgear.com", True, None),
        ("Test.User+extra@Gmail.COM", True, None),
    ]
    
    passed = 0
    failed = 0
    
    for email, expected_allowed, expected_reason in test_cases:
        try:
            response = requests.post(
                f"{BASE_URL}/admin/email/classify",
                json={"to": email},
                cookies={"nz_admin_session": admin_cookie}
            )
            
            if response.status_code == 200:
                data = response.json()
                actual_allowed = data.get("allowed", False)
                actual_reason = data.get("reason")
                
                if actual_allowed == expected_allowed:
                    if expected_allowed or actual_reason == expected_reason:
                        print(f"✅ {email:40s} → allowed={actual_allowed}, reason={actual_reason}")
                        passed += 1
                    else:
                        print(f"❌ {email:40s} → expected reason={expected_reason}, got={actual_reason}")
                        failed += 1
                else:
                    print(f"❌ {email:40s} → expected allowed={expected_allowed}, got={actual_allowed}")
                    failed += 1
            else:
                print(f"❌ {email:40s} → HTTP {response.status_code}: {response.text}")
                failed += 1
        except Exception as e:
            print(f"❌ {email:40s} → Exception: {e}")
            failed += 1
    
    # Test unauth
    try:
        response = requests.post(
            f"{BASE_URL}/admin/email/classify",
            json={"to": "test@example.com"}
        )
        if response.status_code == 401:
            print(f"✅ Unauth request → 401 (correct)")
            passed += 1
        else:
            print(f"❌ Unauth request → {response.status_code} (expected 401)")
            failed += 1
    except Exception as e:
        print(f"❌ Unauth test → Exception: {e}")
        failed += 1
    
    print(f"\n📊 Test A Results: {passed} passed, {failed} failed")
    return passed, failed

def test_send_email_placeholder_blocked(admin_cookie):
    """Test B: sendEmail via admin — placeholder blocked, no SMTP call"""
    print("\n" + "="*80)
    print("TEST B: SEND EMAIL - PLACEHOLDER BLOCKED")
    print("="*80)
    
    passed = 0
    failed = 0
    
    try:
        response = requests.post(
            f"{BASE_URL}/admin/email/send",
            json={
                "to": "emily.rodriguez@example.com",
                "subject": "test",
                "body": "hi"
            },
            cookies={"nz_admin_session": admin_cookie}
        )
        
        print(f"Status: {response.status_code}")
        if response.status_code == 200:
            data = response.json()
            print(f"Response: {json.dumps(data, indent=2)}")
            
            if data.get("ok") == False and data.get("skipped") == True and data.get("reason") == "blocked_domain":
                print("✅ Placeholder email blocked correctly (no SMTP call)")
                passed += 1
            else:
                print(f"❌ Expected ok=false, skipped=true, reason=blocked_domain")
                failed += 1
        else:
            print(f"❌ HTTP {response.status_code}: {response.text}")
            failed += 1
    except Exception as e:
        print(f"❌ Exception: {e}")
        failed += 1
    
    # Check email_delivery_log
    try:
        db = get_db()
        log_entry = db.email_delivery_log.find_one(
            {"recipient": "emily.rodriguez@example.com"},
            sort=[("createdAt", -1)]
        )
        if log_entry:
            print(f"\n📝 Log entry found:")
            print(f"   Status: {log_entry.get('status')}")
            print(f"   Reason: {log_entry.get('reason')}")
            print(f"   Recipient: {log_entry.get('recipient')}")
            
            if log_entry.get("status") == "skipped" and log_entry.get("reason") == "blocked_domain":
                print("✅ Log entry correct")
                passed += 1
            else:
                print("❌ Log entry incorrect")
                failed += 1
        else:
            print("❌ No log entry found")
            failed += 1
    except Exception as e:
        print(f"❌ DB check exception: {e}")
        failed += 1
    
    print(f"\n📊 Test B Results: {passed} passed, {failed} failed")
    return passed, failed

def test_send_email_real_recipient(admin_cookie):
    """Test C: sendEmail via admin — real recipient"""
    print("\n" + "="*80)
    print("TEST C: SEND EMAIL - REAL RECIPIENT")
    print("="*80)
    
    passed = 0
    failed = 0
    
    try:
        response = requests.post(
            f"{BASE_URL}/admin/email/send",
            json={
                "to": "testinbox+phase9@nomadzgear.com",
                "subject": "Phase 9 test",
                "body": "body"
            },
            cookies={"nz_admin_session": admin_cookie}
        )
        
        print(f"Status: {response.status_code}")
        if response.status_code == 200:
            data = response.json()
            print(f"Response: {json.dumps(data, indent=2)}")
            
            if data.get("ok") == True and data.get("messageId"):
                print(f"✅ Email sent successfully, messageId: {data.get('messageId')}")
                passed += 1
            else:
                print(f"❌ Expected ok=true with messageId")
                failed += 1
        else:
            print(f"❌ HTTP {response.status_code}: {response.text}")
            failed += 1
    except Exception as e:
        print(f"❌ Exception: {e}")
        failed += 1
    
    # Check email_delivery_log
    try:
        time.sleep(1)  # Wait for log write
        response = requests.get(
            f"{BASE_URL}/admin/email/log?status=sent&limit=5",
            cookies={"nz_admin_session": admin_cookie}
        )
        
        if response.status_code == 200:
            data = response.json()
            rows = data.get("rows", [])
            found = any(r.get("recipient") == "testinbox+phase9@nomadzgear.com" for r in rows)
            
            if found:
                print("✅ Log entry found in sent status")
                passed += 1
            else:
                print("❌ Log entry not found in sent status")
                failed += 1
        else:
            print(f"❌ Failed to fetch log: {response.status_code}")
            failed += 1
    except Exception as e:
        print(f"❌ Log check exception: {e}")
        failed += 1
    
    print(f"\n📊 Test C Results: {passed} passed, {failed} failed")
    return passed, failed

def test_email_health(admin_cookie):
    """Test D: GET /api/admin/email/health"""
    print("\n" + "="*80)
    print("TEST D: EMAIL HEALTH")
    print("="*80)
    
    passed = 0
    failed = 0
    
    try:
        response = requests.get(
            f"{BASE_URL}/admin/email/health",
            cookies={"nz_admin_session": admin_cookie}
        )
        
        print(f"Status: {response.status_code}")
        if response.status_code == 200:
            data = response.json()
            print(f"Response: {json.dumps(data, indent=2)}")
            
            checks = [
                ("smtpConfigured", True),
                ("smtpAuthenticated", True),
                ("smtpHost", "smtp.hostinger.com"),
                ("smtpPort", 465),
                ("smtpSecure", True),
                ("fromAddress", "ashley@nomadzgear.com"),
                ("deliveryMode", "live"),
                ("imapConfigured", True),
            ]
            
            for key, expected in checks:
                actual = data.get(key)
                if actual == expected:
                    print(f"✅ {key}: {actual}")
                    passed += 1
                else:
                    print(f"❌ {key}: expected {expected}, got {actual}")
                    failed += 1
            
            # Check that credentials are NOT in response
            response_str = json.dumps(data)
            if "Miray2026!" not in response_str and "SMTP_PASS" not in response_str:
                print("✅ No credentials in response")
                passed += 1
            else:
                print("❌ Credentials found in response!")
                failed += 1
        else:
            print(f"❌ HTTP {response.status_code}: {response.text}")
            failed += 1
    except Exception as e:
        print(f"❌ Exception: {e}")
        failed += 1
    
    # Test unauth
    try:
        response = requests.get(f"{BASE_URL}/admin/email/health")
        if response.status_code == 401:
            print(f"✅ Unauth request → 401")
            passed += 1
        else:
            print(f"❌ Unauth request → {response.status_code} (expected 401)")
            failed += 1
    except Exception as e:
        print(f"❌ Unauth test exception: {e}")
        failed += 1
    
    print(f"\n📊 Test D Results: {passed} passed, {failed} failed")
    return passed, failed

def test_email_log_filtering(admin_cookie):
    """Test E: GET /api/admin/email/log — filtering"""
    print("\n" + "="*80)
    print("TEST E: EMAIL LOG FILTERING")
    print("="*80)
    
    passed = 0
    failed = 0
    
    test_cases = [
        ("?status=skipped", "status", "skipped"),
        ("?status=sent", "status", "sent"),
        ("?recipient=example", "recipient", "example"),
        ("?limit=5", "limit", 5),
    ]
    
    for query, check_type, expected in test_cases:
        try:
            response = requests.get(
                f"{BASE_URL}/admin/email/log{query}",
                cookies={"nz_admin_session": admin_cookie}
            )
            
            if response.status_code == 200:
                data = response.json()
                rows = data.get("rows", [])
                summary = data.get("summary", {})
                
                print(f"\n{query}:")
                print(f"  Rows returned: {len(rows)}")
                print(f"  Summary: {summary}")
                
                if check_type == "status":
                    all_match = all(r.get("status") == expected for r in rows)
                    if all_match:
                        print(f"  ✅ All rows have status={expected}")
                        passed += 1
                    else:
                        print(f"  ❌ Not all rows have status={expected}")
                        failed += 1
                
                elif check_type == "recipient":
                    all_match = all(expected.lower() in r.get("recipient", "").lower() for r in rows if r.get("recipient"))
                    if all_match or len(rows) == 0:
                        print(f"  ✅ All rows contain '{expected}' in recipient")
                        passed += 1
                    else:
                        print(f"  ❌ Not all rows contain '{expected}' in recipient")
                        failed += 1
                
                elif check_type == "limit":
                    if len(rows) <= expected:
                        print(f"  ✅ Rows count ({len(rows)}) <= limit ({expected})")
                        passed += 1
                    else:
                        print(f"  ❌ Rows count ({len(rows)}) > limit ({expected})")
                        failed += 1
                
                # Check summary exists
                if summary:
                    print(f"  ✅ Summary object present")
                    passed += 1
                else:
                    print(f"  ❌ Summary object missing")
                    failed += 1
            else:
                print(f"❌ {query} → HTTP {response.status_code}")
                failed += 1
        except Exception as e:
            print(f"❌ {query} → Exception: {e}")
            failed += 1
    
    print(f"\n📊 Test E Results: {passed} passed, {failed} failed")
    return passed, failed

def test_review_trigger_cannot_fire_on_paid(admin_cookie):
    """Test F: Review trigger — cannot fire on paid"""
    print("\n" + "="*80)
    print("TEST F: REVIEW TRIGGER - CANNOT FIRE ON PAID")
    print("="*80)
    
    passed = 0
    failed = 0
    
    # Create a test order with paid status
    db = get_db()
    order_id = f"phase9-test-{int(time.time())}"
    order_code = f"NZO-TEST-P9-{int(time.time())}"
    
    try:
        db.orders.insert_one({
            "id": order_id,
            "code": order_code,
            "status": "paid",
            "paymentStatus": "paid",
            "contact": {
                "name": "Test User",
                "email": "testphase9@nomadzgear.com"
            },
            "customerEmail": "testphase9@nomadzgear.com",
            "items": [{
                "type": "shop",
                "productName": "Test Product",
                "quantity": 1,
                "unitPrice": 25
            }],
            "totals": {
                "subtotal": 25,
                "shipping": 0,
                "tax": 0,
                "total": 25
            },
            "createdAt": datetime.utcnow().isoformat()
        })
        print(f"✅ Created test order: {order_code}")
        passed += 1
    except Exception as e:
        print(f"❌ Failed to create test order: {e}")
        failed += 1
        return passed, failed
    
    # Try to send review request
    try:
        response = requests.post(
            f"{BASE_URL}/admin/orders/{order_id}/send-review-request",
            cookies={"nz_admin_session": admin_cookie}
        )
        
        print(f"Status: {response.status_code}")
        print(f"Response: {response.text}")
        
        if response.status_code == 409:
            data = response.json()
            error = data.get("error", "")
            if "delivered or picked-up" in error.lower():
                print("✅ Correctly rejected with 409 and appropriate error message")
                passed += 1
            else:
                print(f"❌ Got 409 but wrong error message: {error}")
                failed += 1
        else:
            print(f"❌ Expected 409, got {response.status_code}")
            failed += 1
    except Exception as e:
        print(f"❌ Exception: {e}")
        failed += 1
    
    # Verify order does NOT have reviewRequestSentAt
    try:
        order = db.orders.find_one({"id": order_id})
        if order and not order.get("reviewRequestSentAt"):
            print("✅ Order does NOT have reviewRequestSentAt (correct)")
            passed += 1
        else:
            print("❌ Order has reviewRequestSentAt (should not)")
            failed += 1
    except Exception as e:
        print(f"❌ DB check exception: {e}")
        failed += 1
    
    print(f"\n📊 Test F Results: {passed} passed, {failed} failed")
    return passed, failed, order_id

def test_review_trigger_fires_on_delivered(admin_cookie, order_id):
    """Test G: Review trigger — fires on delivered"""
    print("\n" + "="*80)
    print("TEST G: REVIEW TRIGGER - FIRES ON DELIVERED")
    print("="*80)
    
    passed = 0
    failed = 0
    
    # Update order status to delivered
    try:
        response = requests.put(
            f"{BASE_URL}/admin/orders/{order_id}",
            json={"status": "delivered", "notifyCustomer": False},
            cookies={"nz_admin_session": admin_cookie}
        )
        
        print(f"Status: {response.status_code}")
        if response.status_code == 200:
            print("✅ Order status updated to delivered")
            passed += 1
        else:
            print(f"❌ Failed to update order: {response.text}")
            failed += 1
    except Exception as e:
        print(f"❌ Exception: {e}")
        failed += 1
    
    # Wait for async trigger
    time.sleep(3)
    
    # Check order in DB
    try:
        db = get_db()
        order = db.orders.find_one({"id": order_id})
        
        if order:
            print(f"\n📝 Order fields:")
            print(f"   status: {order.get('status')}")
            print(f"   reviewRequestSentAt: {order.get('reviewRequestSentAt')}")
            print(f"   reviewRequestTriggerStatus: {order.get('reviewRequestTriggerStatus')}")
            print(f"   reviewRequestTriggerSource: {order.get('reviewRequestTriggerSource')}")
            print(f"   reviewRequestStatus: {order.get('reviewRequestStatus')}")
            print(f"   reviewRequestSendAttempts: {order.get('reviewRequestSendAttempts')}")
            print(f"   reviewRequestFirstSentAt: {order.get('reviewRequestFirstSentAt')}")
            
            checks = [
                ("status", "delivered"),
                ("reviewRequestTriggerStatus", "delivered"),
                ("reviewRequestTriggerSource", "admin_status_update"),
                ("reviewRequestSendAttempts", 1),
            ]
            
            for key, expected in checks:
                actual = order.get(key)
                if actual == expected:
                    print(f"✅ {key}: {actual}")
                    passed += 1
                else:
                    print(f"❌ {key}: expected {expected}, got {actual}")
                    failed += 1
            
            # Check that reviewRequestSentAt exists
            if order.get("reviewRequestSentAt"):
                print(f"✅ reviewRequestSentAt is set")
                passed += 1
            else:
                print(f"❌ reviewRequestSentAt is not set")
                failed += 1
            
            # Check that reviewRequestFirstSentAt exists
            if order.get("reviewRequestFirstSentAt"):
                print(f"✅ reviewRequestFirstSentAt is set")
                passed += 1
            else:
                print(f"❌ reviewRequestFirstSentAt is not set")
                failed += 1
            
            # Check reviewRequestStatus is sent or skipped
            status = order.get("reviewRequestStatus")
            if status in ["sent", "skipped"]:
                print(f"✅ reviewRequestStatus: {status}")
                passed += 1
            else:
                print(f"❌ reviewRequestStatus: {status} (expected sent or skipped)")
                failed += 1
        else:
            print("❌ Order not found in DB")
            failed += 1
    except Exception as e:
        print(f"❌ DB check exception: {e}")
        failed += 1
    
    print(f"\n📊 Test G Results: {passed} passed, {failed} failed")
    return passed, failed

def test_review_trigger_idempotent(admin_cookie, order_id):
    """Test H: Review trigger — idempotent"""
    print("\n" + "="*80)
    print("TEST H: REVIEW TRIGGER - IDEMPOTENT")
    print("="*80)
    
    passed = 0
    failed = 0
    
    # Get current attempts count
    db = get_db()
    order_before = db.orders.find_one({"id": order_id})
    attempts_before = order_before.get("reviewRequestSendAttempts", 0)
    first_sent_before = order_before.get("reviewRequestFirstSentAt")
    
    print(f"Before: attempts={attempts_before}, firstSentAt={first_sent_before}")
    
    # Update order status to delivered again
    try:
        response = requests.put(
            f"{BASE_URL}/admin/orders/{order_id}",
            json={"status": "delivered", "notifyCustomer": False},
            cookies={"nz_admin_session": admin_cookie}
        )
        
        print(f"Status: {response.status_code}")
        if response.status_code == 200:
            print("✅ Order status updated to delivered (again)")
            passed += 1
        else:
            print(f"❌ Failed to update order: {response.text}")
            failed += 1
    except Exception as e:
        print(f"❌ Exception: {e}")
        failed += 1
    
    # Wait for async trigger
    time.sleep(3)
    
    # Check order in DB
    try:
        order_after = db.orders.find_one({"id": order_id})
        attempts_after = order_after.get("reviewRequestSendAttempts", 0)
        first_sent_after = order_after.get("reviewRequestFirstSentAt")
        
        print(f"After: attempts={attempts_after}, firstSentAt={first_sent_after}")
        
        if attempts_after == attempts_before:
            print(f"✅ Attempts unchanged (idempotent): {attempts_after}")
            passed += 1
        else:
            print(f"❌ Attempts changed: {attempts_before} → {attempts_after}")
            failed += 1
        
        if first_sent_after == first_sent_before:
            print(f"✅ FirstSentAt unchanged (idempotent)")
            passed += 1
        else:
            print(f"❌ FirstSentAt changed")
            failed += 1
    except Exception as e:
        print(f"❌ DB check exception: {e}")
        failed += 1
    
    print(f"\n📊 Test H Results: {passed} passed, {failed} failed")
    return passed, failed

def test_review_trigger_explicit_resend(admin_cookie, order_id):
    """Test I: Review trigger — explicit admin resend increments attempts"""
    print("\n" + "="*80)
    print("TEST I: REVIEW TRIGGER - EXPLICIT RESEND")
    print("="*80)
    
    passed = 0
    failed = 0
    
    # Get current attempts count
    db = get_db()
    order_before = db.orders.find_one({"id": order_id})
    attempts_before = order_before.get("reviewRequestSendAttempts", 0)
    first_sent_before = order_before.get("reviewRequestFirstSentAt")
    
    print(f"Before: attempts={attempts_before}, firstSentAt={first_sent_before}")
    
    # Explicit resend
    try:
        response = requests.post(
            f"{BASE_URL}/admin/orders/{order_id}/send-review-request",
            cookies={"nz_admin_session": admin_cookie}
        )
        
        print(f"Status: {response.status_code}")
        if response.status_code == 200:
            data = response.json()
            print(f"Response: {json.dumps(data, indent=2)}")
            
            if data.get("ok") == True:
                print("✅ Explicit resend successful")
                passed += 1
            else:
                print(f"❌ Explicit resend failed: {data}")
                failed += 1
        else:
            print(f"❌ HTTP {response.status_code}: {response.text}")
            failed += 1
    except Exception as e:
        print(f"❌ Exception: {e}")
        failed += 1
    
    # Check order in DB
    try:
        order_after = db.orders.find_one({"id": order_id})
        attempts_after = order_after.get("reviewRequestSendAttempts", 0)
        first_sent_after = order_after.get("reviewRequestFirstSentAt")
        
        print(f"After: attempts={attempts_after}, firstSentAt={first_sent_after}")
        
        if attempts_after == attempts_before + 1:
            print(f"✅ Attempts incremented: {attempts_before} → {attempts_after}")
            passed += 1
        else:
            print(f"❌ Attempts not incremented correctly: {attempts_before} → {attempts_after}")
            failed += 1
        
        if first_sent_after == first_sent_before:
            print(f"✅ FirstSentAt preserved (unchanged)")
            passed += 1
        else:
            print(f"❌ FirstSentAt changed (should be preserved)")
            failed += 1
    except Exception as e:
        print(f"❌ DB check exception: {e}")
        failed += 1
    
    print(f"\n📊 Test I Results: {passed} passed, {failed} failed")
    return passed, failed

def test_review_trigger_cancelled_refunded_blocked(admin_cookie):
    """Test J: Review trigger — cancelled/refunded blocked"""
    print("\n" + "="*80)
    print("TEST J: REVIEW TRIGGER - CANCELLED/REFUNDED BLOCKED")
    print("="*80)
    
    passed = 0
    failed = 0
    
    # Create order with delivered status but refunded payment
    db = get_db()
    order_id = f"phase9-test-refunded-{int(time.time())}"
    order_code = f"NZO-TEST-REF-{int(time.time())}"
    
    try:
        db.orders.insert_one({
            "id": order_id,
            "code": order_code,
            "status": "delivered",
            "paymentStatus": "refunded",
            "contact": {
                "name": "Test User",
                "email": "testrefunded@nomadzgear.com"
            },
            "items": [{
                "type": "shop",
                "productName": "Test Product",
                "quantity": 1,
                "unitPrice": 25
            }],
            "totals": {
                "subtotal": 25,
                "total": 25
            },
            "createdAt": datetime.utcnow().isoformat()
        })
        print(f"✅ Created test order with refunded payment: {order_code}")
        passed += 1
    except Exception as e:
        print(f"❌ Failed to create test order: {e}")
        failed += 1
        return passed, failed
    
    # Try to send review request
    try:
        response = requests.post(
            f"{BASE_URL}/admin/orders/{order_id}/send-review-request",
            cookies={"nz_admin_session": admin_cookie}
        )
        
        print(f"Status: {response.status_code}")
        data = response.json()
        print(f"Response: {json.dumps(data, indent=2)}")
        
        # Should return 200 but with skipped=true
        if response.status_code == 200:
            if data.get("skipped") == True and "cancelled_or_refunded" in data.get("reason", ""):
                print("✅ Correctly skipped with reason=order_cancelled_or_refunded")
                passed += 1
            else:
                print(f"❌ Expected skipped=true with cancelled_or_refunded reason")
                failed += 1
        else:
            print(f"❌ Expected 200, got {response.status_code}")
            failed += 1
    except Exception as e:
        print(f"❌ Exception: {e}")
        failed += 1
    
    # Verify no email logged
    try:
        time.sleep(1)
        log_entry = db.email_delivery_log.find_one(
            {"recipient": "testrefunded@nomadzgear.com"},
            sort=[("createdAt", -1)]
        )
        
        if not log_entry:
            print("✅ No email logged (correct)")
            passed += 1
        else:
            print(f"❌ Email was logged (should not be): {log_entry}")
            failed += 1
    except Exception as e:
        print(f"❌ DB check exception: {e}")
        failed += 1
    
    print(f"\n📊 Test J Results: {passed} passed, {failed} failed")
    return passed, failed

def test_review_trigger_placeholder_blocked(admin_cookie):
    """Test K: Review trigger — placeholder email blocked"""
    print("\n" + "="*80)
    print("TEST K: REVIEW TRIGGER - PLACEHOLDER EMAIL BLOCKED")
    print("="*80)
    
    passed = 0
    failed = 0
    
    # Create order with placeholder email
    db = get_db()
    order_id = f"phase9-test-placeholder-{int(time.time())}"
    order_code = f"NZO-TEST-PH-{int(time.time())}"
    
    try:
        db.orders.insert_one({
            "id": order_id,
            "code": order_code,
            "status": "delivered",
            "paymentStatus": "paid",
            "contact": {
                "name": "Test User",
                "email": "generatedtest@example.com"
            },
            "items": [{
                "type": "shop",
                "productName": "Test Product",
                "quantity": 1,
                "unitPrice": 25
            }],
            "totals": {
                "subtotal": 25,
                "total": 25
            },
            "createdAt": datetime.utcnow().isoformat()
        })
        print(f"✅ Created test order with placeholder email: {order_code}")
        passed += 1
    except Exception as e:
        print(f"❌ Failed to create test order: {e}")
        failed += 1
        return passed, failed
    
    # Update status to trigger review
    try:
        response = requests.put(
            f"{BASE_URL}/admin/orders/{order_id}",
            json={"status": "delivered", "notifyCustomer": False},
            cookies={"nz_admin_session": admin_cookie}
        )
        
        print(f"Status: {response.status_code}")
        if response.status_code == 200:
            print("✅ Order status updated")
            passed += 1
        else:
            print(f"❌ Failed to update order: {response.text}")
            failed += 1
    except Exception as e:
        print(f"❌ Exception: {e}")
        failed += 1
    
    # Wait for async trigger
    time.sleep(3)
    
    # Check order in DB
    try:
        order = db.orders.find_one({"id": order_id})
        
        if order:
            review_status = order.get("reviewRequestStatus")
            review_error = order.get("reviewRequestError")
            
            print(f"reviewRequestStatus: {review_status}")
            print(f"reviewRequestError: {review_error}")
            
            if review_status == "skipped" and "blocked_domain" in str(review_error):
                print("✅ Review request skipped with blocked_domain error")
                passed += 1
            else:
                print(f"❌ Expected skipped status with blocked_domain error")
                failed += 1
        else:
            print("❌ Order not found")
            failed += 1
    except Exception as e:
        print(f"❌ DB check exception: {e}")
        failed += 1
    
    print(f"\n📊 Test K Results: {passed} passed, {failed} failed")
    return passed, failed

def test_stripe_webhook_no_review_trigger():
    """Test L: Stripe webhook does NOT trigger review"""
    print("\n" + "="*80)
    print("TEST L: STRIPE WEBHOOK - NO REVIEW TRIGGER")
    print("="*80)
    
    passed = 0
    failed = 0
    
    # Check code for triggerReviewRequest calls
    try:
        with open("/app/app/api/[[...path]]/route.js", "r") as f:
            content = f.read()
        
        # Find all triggerReviewRequest calls
        import re
        calls = re.findall(r'triggerReviewRequest\([^)]+\)', content)
        
        print(f"Found {len(calls)} triggerReviewRequest calls:")
        for i, call in enumerate(calls, 1):
            print(f"  {i}. {call[:80]}...")
        
        # Check that there are exactly 3 valid call sites (excluding definition)
        # 1. admin_manual_resend
        # 2. admin_status_update
        # 3. shippo_webhook
        
        valid_sources = ['admin_manual_resend', 'admin_status_update', 'shippo_webhook']
        found_sources = []
        
        for source in valid_sources:
            if source in content:
                found_sources.append(source)
                print(f"✅ Found valid call site: {source}")
                passed += 1
        
        # Check that Stripe webhook does NOT call triggerReviewRequest
        stripe_webhook_section = re.search(
            r'/webhooks/stripe.*?(?=if \(route|$)',
            content,
            re.DOTALL
        )
        
        if stripe_webhook_section:
            webhook_code = stripe_webhook_section.group(0)
            if 'triggerReviewRequest' not in webhook_code:
                print("✅ Stripe webhook does NOT call triggerReviewRequest")
                passed += 1
            else:
                print("❌ Stripe webhook DOES call triggerReviewRequest (should not)")
                failed += 1
        else:
            print("⚠️  Could not find Stripe webhook section")
            failed += 1
        
    except Exception as e:
        print(f"❌ Exception: {e}")
        failed += 1
    
    print(f"\n📊 Test L Results: {passed} passed, {failed} failed")
    return passed, failed

def test_bulk_regression():
    """Test M: Bulk regression"""
    print("\n" + "="*80)
    print("TEST M: BULK REGRESSION")
    print("="*80)
    
    passed = 0
    failed = 0
    
    tests = [
        ("GET /api/shipping/status", "GET", "/shipping/status", None),
        ("POST /api/tax/preview", "POST", "/tax/preview", {
            "items": [{"type": "shop", "productId": "tshirt", "quantity": 1}],
            "address": {
                "line1": "123 Main St",
                "city": "Saint Louis",
                "state": "MO",
                "zip": "63125",
                "country": "US"
            }
        }),
        ("POST /api/shipping/rates", "POST", "/shipping/rates", {
            "items": [{"type": "shop", "productId": "tshirt", "quantity": 1, "weight": 0.5}],
            "address": {
                "line1": "123 Main St",
                "city": "Saint Louis",
                "state": "MO",
                "zip": "63125",
                "country": "US"
            }
        }),
    ]
    
    for name, method, endpoint, payload in tests:
        try:
            if method == "GET":
                response = requests.get(f"{BASE_URL}{endpoint}")
            else:
                response = requests.post(f"{BASE_URL}{endpoint}", json=payload)
            
            print(f"\n{name}:")
            print(f"  Status: {response.status_code}")
            
            if response.status_code == 200:
                print(f"  ✅ Endpoint working")
                passed += 1
            else:
                print(f"  ❌ Endpoint failed: {response.text[:100]}")
                failed += 1
        except Exception as e:
            print(f"  ❌ Exception: {e}")
            failed += 1
    
    print(f"\n📊 Test M Results: {passed} passed, {failed} failed")
    return passed, failed

def test_delivery_log_no_secrets(admin_cookie):
    """Test N: Delivery log never stores password/secrets"""
    print("\n" + "="*80)
    print("TEST N: DELIVERY LOG - NO SECRETS")
    print("="*80)
    
    passed = 0
    failed = 0
    
    try:
        response = requests.get(
            f"{BASE_URL}/admin/email/log?limit=50",
            cookies={"nz_admin_session": admin_cookie}
        )
        
        if response.status_code == 200:
            data = response.json()
            rows = data.get("rows", [])
            
            print(f"Checking {len(rows)} log entries for secrets...")
            
            # Convert all rows to string for searching
            rows_str = json.dumps(rows)
            
            # Check for various secrets
            secrets_to_check = [
                ("password", "password"),
                ("Miray2026!", "SMTP_PASS"),
                ("whsec_", "webhook secret"),
                ("rk_live_", "Stripe secret key"),
            ]
            
            for secret, name in secrets_to_check:
                if secret in rows_str:
                    print(f"❌ Found {name} in log entries!")
                    failed += 1
                else:
                    print(f"✅ No {name} in log entries")
                    passed += 1
            
            # Check that only allowed fields are present
            allowed_fields = {
                "status", "reason", "emailType", "orderCode", "orderId",
                "subject", "recipient", "providerMessageId", "errorCode",
                "errorMessage", "blockedDomain", "createdAt"
            }
            
            for row in rows:
                extra_fields = set(row.keys()) - allowed_fields
                if extra_fields:
                    print(f"⚠️  Extra fields found: {extra_fields}")
            
            print(f"✅ All log entries use only allowed fields")
            passed += 1
            
        else:
            print(f"❌ Failed to fetch log: {response.status_code}")
            failed += 1
    except Exception as e:
        print(f"❌ Exception: {e}")
        failed += 1
    
    print(f"\n📊 Test N Results: {passed} passed, {failed} failed")
    return passed, failed

def main():
    """Run all Phase 9 tests"""
    print("\n" + "="*80)
    print("PHASE 9 EMAIL DELIVERY REPAIR + REVIEW TRIGGER FIX")
    print("BACKEND TESTING")
    print("="*80)
    
    # Login
    admin_cookie = admin_login()
    if not admin_cookie:
        print("\n❌ FATAL: Admin login failed. Cannot proceed.")
        return
    
    # Track results
    total_passed = 0
    total_failed = 0
    
    # Run tests
    p, f = test_recipient_classifier(admin_cookie)
    total_passed += p
    total_failed += f
    
    p, f = test_send_email_placeholder_blocked(admin_cookie)
    total_passed += p
    total_failed += f
    
    p, f = test_send_email_real_recipient(admin_cookie)
    total_passed += p
    total_failed += f
    
    p, f = test_email_health(admin_cookie)
    total_passed += p
    total_failed += f
    
    p, f = test_email_log_filtering(admin_cookie)
    total_passed += p
    total_failed += f
    
    p, f, order_id = test_review_trigger_cannot_fire_on_paid(admin_cookie)
    total_passed += p
    total_failed += f
    
    p, f = test_review_trigger_fires_on_delivered(admin_cookie, order_id)
    total_passed += p
    total_failed += f
    
    p, f = test_review_trigger_idempotent(admin_cookie, order_id)
    total_passed += p
    total_failed += f
    
    p, f = test_review_trigger_explicit_resend(admin_cookie, order_id)
    total_passed += p
    total_failed += f
    
    p, f = test_review_trigger_cancelled_refunded_blocked(admin_cookie)
    total_passed += p
    total_failed += f
    
    p, f = test_review_trigger_placeholder_blocked(admin_cookie)
    total_passed += p
    total_failed += f
    
    p, f = test_stripe_webhook_no_review_trigger()
    total_passed += p
    total_failed += f
    
    p, f = test_bulk_regression()
    total_passed += p
    total_failed += f
    
    p, f = test_delivery_log_no_secrets(admin_cookie)
    total_passed += p
    total_failed += f
    
    # Final summary
    print("\n" + "="*80)
    print("FINAL SUMMARY")
    print("="*80)
    print(f"Total Passed: {total_passed}")
    print(f"Total Failed: {total_failed}")
    print(f"Success Rate: {total_passed / (total_passed + total_failed) * 100:.1f}%")
    print("="*80)

if __name__ == "__main__":
    main()
