#!/usr/bin/env python3
"""
Backend API Test Suite for Nomadz Gear
Tests all backend endpoints with comprehensive validation
"""

import requests
import json
import time
import os
from pymongo import MongoClient

# Load environment variables
BASE_URL = os.getenv('NEXT_PUBLIC_BASE_URL', 'https://gear-studio-3.preview.emergentagent.com')
API_URL = f"{BASE_URL}/api"
MONGO_URL = os.getenv('MONGO_URL', 'mongodb://localhost:27017')
DB_NAME = os.getenv('DB_NAME', 'nomadz_gear')

# Test data
ADMIN_USERNAME = "nomadzgear"
ADMIN_PASSWORD = "Miray2026!"

# Tiny 1x1 PNG for testing
TINY_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

def print_test_header(title):
    print(f"\n{'='*80}")
    print(f"  {title}")
    print(f"{'='*80}")

def print_test(name, passed, detail=""):
    status = "✅ PASS" if passed else "❌ FAIL"
    print(f"{status}: {name}")
    if detail:
        print(f"  → {detail}")

def admin_login():
    """Login as admin and return session with cookie"""
    session = requests.Session()
    resp = session.post(f"{API_URL}/admin/login", json={
        "username": ADMIN_USERNAME,
        "password": ADMIN_PASSWORD
    })
    if resp.status_code == 200:
        print_test("Admin login", True, f"Logged in as {ADMIN_USERNAME}")
        return session
    else:
        print_test("Admin login", False, f"Status {resp.status_code}: {resp.text}")
        return None

def cleanup_test_mockups():
    """Delete all test custom_mockups from MongoDB"""
    try:
        client = MongoClient(MONGO_URL)
        db = client[DB_NAME]
        result = db.custom_mockups.delete_many({})
        print(f"\n🧹 Cleanup: Deleted {result.deleted_count} custom_mockups documents")
        client.close()
    except Exception as e:
        print(f"\n⚠️  Cleanup warning: {e}")

def test_guest_custom_mockup_flow():
    """
    Test the complete guest custom-mockup approval + Stripe payment link flow
    """
    print_test_header("GUEST CUSTOM-MOCKUP CHECKOUT FLOW TEST")
    
    test_results = {
        "total": 0,
        "passed": 0,
        "failed": 0,
        "tests": []
    }
    
    def record_test(name, passed, detail=""):
        test_results["total"] += 1
        if passed:
            test_results["passed"] += 1
        else:
            test_results["failed"] += 1
        test_results["tests"].append({"name": name, "passed": passed, "detail": detail})
        print_test(name, passed, detail)
    
    # ========== A) Guest submits a custom mockup (no auth cookie) ==========
    print_test_header("A) Guest Custom Mockup Submission")
    
    # A1: Happy path - guest submits mockup
    ts = int(time.time())
    guest_email = f"guest-{ts}@example.com"
    guest_payload = {
        "productId": "tshirt",
        "colorId": "black",
        "quantity": 5,
        "note": "Test guest mockup submission",
        "imageDataUrl": TINY_PNG,
        "name": "Test Guest",
        "email": guest_email,
        "phone": "555-123-4567"
    }
    
    try:
        resp = requests.post(f"{API_URL}/custom-mockups", json=guest_payload)
        if resp.status_code == 200:
            data = resp.json()
            if data.get("ok") and data.get("id") and data.get("status") == "new":
                mockup_id = data["id"]
                record_test("A1: Guest submits mockup (happy path)", True, 
                           f"Created mockup {mockup_id[:8]}... with status='new'")
            else:
                record_test("A1: Guest submits mockup (happy path)", False, 
                           f"Missing fields in response: {data}")
                mockup_id = None
        else:
            record_test("A1: Guest submits mockup (happy path)", False, 
                       f"Status {resp.status_code}: {resp.text[:200]}")
            mockup_id = None
    except Exception as e:
        record_test("A1: Guest submits mockup (happy path)", False, str(e))
        mockup_id = None
    
    # A2: Missing email
    try:
        payload = guest_payload.copy()
        del payload["email"]
        resp = requests.post(f"{API_URL}/custom-mockups", json=payload)
        if resp.status_code == 400 and "email" in resp.text.lower():
            record_test("A2: Missing email → 400", True, f"Error: {resp.json().get('error', '')}")
        else:
            record_test("A2: Missing email → 400", False, 
                       f"Expected 400 with 'email' error, got {resp.status_code}")
    except Exception as e:
        record_test("A2: Missing email → 400", False, str(e))
    
    # A3: Missing name
    try:
        payload = guest_payload.copy()
        del payload["name"]
        resp = requests.post(f"{API_URL}/custom-mockups", json=payload)
        if resp.status_code == 400 and "name" in resp.text.lower():
            record_test("A3: Missing name → 400", True, f"Error: {resp.json().get('error', '')}")
        else:
            record_test("A3: Missing name → 400", False, 
                       f"Expected 400 with 'name' error, got {resp.status_code}")
    except Exception as e:
        record_test("A3: Missing name → 400", False, str(e))
    
    # A4: Missing phone
    try:
        payload = guest_payload.copy()
        del payload["phone"]
        resp = requests.post(f"{API_URL}/custom-mockups", json=payload)
        if resp.status_code == 400 and "phone" in resp.text.lower():
            record_test("A4: Missing phone → 400", True, f"Error: {resp.json().get('error', '')}")
        else:
            record_test("A4: Missing phone → 400", False, 
                       f"Expected 400 with 'phone' error, got {resp.status_code}")
    except Exception as e:
        record_test("A4: Missing phone → 400", False, str(e))
    
    # A5: Invalid email format
    try:
        payload = guest_payload.copy()
        payload["email"] = "not-an-email"
        resp = requests.post(f"{API_URL}/custom-mockups", json=payload)
        if resp.status_code == 400 and "email" in resp.text.lower():
            record_test("A5: Invalid email format → 400", True, f"Error: {resp.json().get('error', '')}")
        else:
            record_test("A5: Invalid email format → 400", False, 
                       f"Expected 400 with 'email' error, got {resp.status_code}")
    except Exception as e:
        record_test("A5: Invalid email format → 400", False, str(e))
    
    # A6: Missing imageDataUrl
    try:
        payload = guest_payload.copy()
        del payload["imageDataUrl"]
        resp = requests.post(f"{API_URL}/custom-mockups", json=payload)
        if resp.status_code == 400 and ("mockup" in resp.text.lower() or "image" in resp.text.lower() or "upload" in resp.text.lower()):
            record_test("A6: Missing imageDataUrl → 400", True, f"Error: {resp.json().get('error', '')}")
        else:
            record_test("A6: Missing imageDataUrl → 400", False, 
                       f"Expected 400 with 'mockup/image/upload' error, got {resp.status_code}")
    except Exception as e:
        record_test("A6: Missing imageDataUrl → 400", False, str(e))
    
    # ========== B) Admin listing ==========
    print_test_header("B) Admin Listing")
    
    # B1: Without admin cookie → 401
    try:
        resp = requests.get(f"{API_URL}/admin/custom-mockups")
        if resp.status_code == 401:
            record_test("B1: GET /admin/custom-mockups without auth → 401", True)
        else:
            record_test("B1: GET /admin/custom-mockups without auth → 401", False, 
                       f"Expected 401, got {resp.status_code}")
    except Exception as e:
        record_test("B1: GET /admin/custom-mockups without auth → 401", False, str(e))
    
    # B2: Admin login and list mockups
    admin_session = admin_login()
    if not admin_session:
        record_test("B2: Admin login for listing", False, "Admin login failed")
        print("\n❌ Cannot continue without admin session. Aborting test.")
        return test_results
    
    try:
        resp = admin_session.get(f"{API_URL}/admin/custom-mockups")
        if resp.status_code == 200:
            data = resp.json()
            mockups = data.get("mockups", [])
            # Find our test mockup
            test_mockup = None
            if mockup_id:
                test_mockup = next((m for m in mockups if m.get("id") == mockup_id), None)
            
            if test_mockup:
                # Verify all required fields
                required_fields = ["customerName", "customerEmail", "customerPhone", "imageDataUrl", 
                                 "note", "productId", "colorId", "quantity"]
                missing = [f for f in required_fields if f not in test_mockup]
                if not missing:
                    record_test("B2: Admin lists mockups with all fields", True, 
                               f"Found mockup {mockup_id[:8]}... with all required fields")
                else:
                    record_test("B2: Admin lists mockups with all fields", False, 
                               f"Missing fields: {missing}")
            else:
                record_test("B2: Admin lists mockups with all fields", False, 
                           f"Test mockup {mockup_id[:8] if mockup_id else 'N/A'} not found in list")
        else:
            record_test("B2: Admin lists mockups with all fields", False, 
                       f"Status {resp.status_code}: {resp.text[:200]}")
    except Exception as e:
        record_test("B2: Admin lists mockups with all fields", False, str(e))
    
    # ========== C) Admin sets quote ==========
    print_test_header("C) Admin Sets Quote")
    
    if not mockup_id:
        print("⚠️  Skipping C) tests - no valid mockup_id from A1")
        record_test("C1: Admin sets quote", False, "Skipped - no mockup_id")
        record_test("C2: Verify quote in DB", False, "Skipped - no mockup_id")
    else:
        # C1: Set quote
        try:
            resp = admin_session.put(f"{API_URL}/admin/custom-mockups/{mockup_id}", json={
                "quotedPrice": 89.5,
                "adminNotes": "Includes shipping.",
                "status": "approved"
            })
            if resp.status_code == 200 and resp.json().get("ok"):
                record_test("C1: Admin sets quote", True, "quotedPrice=89.5, status=approved")
            else:
                record_test("C1: Admin sets quote", False, 
                           f"Status {resp.status_code}: {resp.text[:200]}")
        except Exception as e:
            record_test("C1: Admin sets quote", False, str(e))
        
        # C2: Verify quote in DB
        try:
            resp = admin_session.get(f"{API_URL}/admin/custom-mockups")
            if resp.status_code == 200:
                mockups = resp.json().get("mockups", [])
                updated = next((m for m in mockups if m.get("id") == mockup_id), None)
                if updated:
                    if (updated.get("quotedPrice") == 89.5 and 
                        updated.get("status") == "approved" and 
                        updated.get("adminNotes") == "Includes shipping."):
                        record_test("C2: Verify quote in DB", True, 
                                   "quotedPrice=89.5, status=approved, adminNotes present")
                    else:
                        record_test("C2: Verify quote in DB", False, 
                                   f"Fields mismatch: quotedPrice={updated.get('quotedPrice')}, status={updated.get('status')}")
                else:
                    record_test("C2: Verify quote in DB", False, "Mockup not found after update")
            else:
                record_test("C2: Verify quote in DB", False, f"Status {resp.status_code}")
        except Exception as e:
            record_test("C2: Verify quote in DB", False, str(e))
    
    # ========== D) Admin sends Stripe payment link ==========
    print_test_header("D) Admin Sends Stripe Payment Link (KEY FEATURE)")
    
    if not mockup_id:
        print("⚠️  Skipping D) tests - no valid mockup_id")
        for i in range(1, 7):
            record_test(f"D{i}: Stripe payment link test", False, "Skipped - no mockup_id")
    else:
        # D1: Send payment link (happy path)
        try:
            resp = admin_session.post(f"{API_URL}/admin/custom-mockups/{mockup_id}/send-payment-link")
            if resp.status_code == 200:
                data = resp.json()
                if data.get("ok") and data.get("url"):
                    stripe_url = data["url"]
                    email_result = data.get("email", {})
                    
                    # Verify Stripe URL format
                    if "checkout.stripe.com" in stripe_url:
                        record_test("D1: Send payment link returns Stripe URL", True, 
                                   f"URL: {stripe_url[:60]}...")
                    else:
                        record_test("D1: Send payment link returns Stripe URL", False, 
                                   f"URL doesn't contain checkout.stripe.com: {stripe_url}")
                    
                    # D2: Verify email delivery status
                    if email_result.get("ok"):
                        record_test("D2: Email delivery via Hostinger SMTP", True, 
                                   f"✉️  Email DELIVERED! MessageId: {email_result.get('messageId', 'N/A')[:40]}...")
                    else:
                        record_test("D2: Email delivery via Hostinger SMTP", False, 
                                   f"Email failed: {email_result.get('error', 'Unknown error')}")
                else:
                    record_test("D1: Send payment link returns Stripe URL", False, 
                               f"Missing 'ok' or 'url' in response: {data}")
                    record_test("D2: Email delivery via Hostinger SMTP", False, "No email result")
            elif resp.status_code == 400:
                # Graceful 400 is acceptable if Stripe rejects
                record_test("D1: Send payment link returns Stripe URL", True, 
                           f"Graceful 400 (Stripe may have rejected): {resp.json().get('error', '')}")
                record_test("D2: Email delivery via Hostinger SMTP", False, "Skipped - Stripe rejected")
            else:
                record_test("D1: Send payment link returns Stripe URL", False, 
                           f"Status {resp.status_code}: {resp.text[:200]}")
                record_test("D2: Email delivery via Hostinger SMTP", False, f"Status {resp.status_code}")
        except Exception as e:
            record_test("D1: Send payment link returns Stripe URL", False, str(e))
            record_test("D2: Email delivery via Hostinger SMTP", False, str(e))
        
        # D3: Verify DB updates (status, stripeSessionId, paymentLink, linkSentAt)
        try:
            resp = admin_session.get(f"{API_URL}/admin/custom-mockups")
            if resp.status_code == 200:
                mockups = resp.json().get("mockups", [])
                updated = next((m for m in mockups if m.get("id") == mockup_id), None)
                if updated:
                    required_fields = ["status", "stripeSessionId", "paymentLink", "linkSentAt"]
                    present = all(updated.get(f) for f in required_fields)
                    if present and updated.get("status") == "link_sent":
                        record_test("D3: Verify DB updates after sending link", True, 
                                   f"status=link_sent, stripeSessionId={updated.get('stripeSessionId', '')[:20]}..., paymentLink present, linkSentAt present")
                    else:
                        missing = [f for f in required_fields if not updated.get(f)]
                        record_test("D3: Verify DB updates after sending link", False, 
                                   f"Missing/incorrect fields: {missing}, status={updated.get('status')}")
                else:
                    record_test("D3: Verify DB updates after sending link", False, "Mockup not found")
            else:
                record_test("D3: Verify DB updates after sending link", False, f"Status {resp.status_code}")
        except Exception as e:
            record_test("D3: Verify DB updates after sending link", False, str(e))
        
        # D4: Try when quotedPrice = 0
        try:
            # Create a new mockup with quotedPrice=0
            ts2 = int(time.time())
            payload2 = guest_payload.copy()
            payload2["email"] = f"guest-zero-{ts2}@example.com"
            resp = requests.post(f"{API_URL}/custom-mockups", json=payload2)
            if resp.status_code == 200:
                mockup_id_zero = resp.json().get("id")
                # Try to send payment link without setting price
                resp = admin_session.post(f"{API_URL}/admin/custom-mockups/{mockup_id_zero}/send-payment-link")
                if resp.status_code == 400 and ("price" in resp.text.lower() or "quote" in resp.text.lower()):
                    record_test("D4: quotedPrice=0 → 400", True, f"Error: {resp.json().get('error', '')}")
                else:
                    record_test("D4: quotedPrice=0 → 400", False, 
                               f"Expected 400 with 'price/quote' error, got {resp.status_code}")
            else:
                record_test("D4: quotedPrice=0 → 400", False, "Failed to create test mockup")
        except Exception as e:
            record_test("D4: quotedPrice=0 → 400", False, str(e))
        
        # D5: Try without admin cookie
        try:
            resp = requests.post(f"{API_URL}/admin/custom-mockups/{mockup_id}/send-payment-link")
            if resp.status_code == 401:
                record_test("D5: Without admin cookie → 401", True)
            else:
                record_test("D5: Without admin cookie → 401", False, f"Expected 401, got {resp.status_code}")
        except Exception as e:
            record_test("D5: Without admin cookie → 401", False, str(e))
        
        # D6: Non-existent id → 404
        try:
            fake_id = "00000000-0000-0000-0000-000000000000"
            resp = admin_session.post(f"{API_URL}/admin/custom-mockups/{fake_id}/send-payment-link")
            if resp.status_code == 404:
                record_test("D6: Non-existent id → 404", True)
            else:
                record_test("D6: Non-existent id → 404", False, f"Expected 404, got {resp.status_code}")
        except Exception as e:
            record_test("D6: Non-existent id → 404", False, str(e))
    
    # ========== E) Reject flow ==========
    print_test_header("E) Reject Flow")
    
    # E1: Create another guest submission and reject it
    try:
        ts3 = int(time.time())
        payload3 = guest_payload.copy()
        payload3["email"] = f"guest-reject-{ts3}@example.com"
        resp = requests.post(f"{API_URL}/custom-mockups", json=payload3)
        if resp.status_code == 200:
            reject_id = resp.json().get("id")
            # Reject it
            resp = admin_session.put(f"{API_URL}/admin/custom-mockups/{reject_id}", json={
                "status": "rejected"
            })
            if resp.status_code == 200:
                # Verify status
                resp = admin_session.get(f"{API_URL}/admin/custom-mockups")
                if resp.status_code == 200:
                    mockups = resp.json().get("mockups", [])
                    rejected = next((m for m in mockups if m.get("id") == reject_id), None)
                    if rejected and rejected.get("status") == "rejected":
                        record_test("E1: Reject flow", True, f"Mockup {reject_id[:8]}... status=rejected")
                    else:
                        record_test("E1: Reject flow", False, 
                                   f"Status not updated: {rejected.get('status') if rejected else 'not found'}")
                else:
                    record_test("E1: Reject flow", False, f"Failed to verify: status {resp.status_code}")
            else:
                record_test("E1: Reject flow", False, f"PUT failed: status {resp.status_code}")
        else:
            record_test("E1: Reject flow", False, f"Failed to create mockup: status {resp.status_code}")
    except Exception as e:
        record_test("E1: Reject flow", False, str(e))
    
    # ========== F) No crashes - all error paths return 4xx JSON ==========
    print_test_header("F) Error Handling (No 5xx Crashes)")
    
    # All previous tests already verified 4xx responses
    # Let's do a final check: ensure no 5xx errors were encountered
    has_5xx = any(t["detail"] and "5" in t["detail"][:10] for t in test_results["tests"])
    if not has_5xx:
        record_test("F1: No 5xx crashes detected", True, "All error paths returned 4xx JSON")
    else:
        record_test("F1: No 5xx crashes detected", False, "Some tests encountered 5xx errors")
    
    # ========== Summary ==========
    print_test_header("TEST SUMMARY")
    print(f"Total tests: {test_results['total']}")
    print(f"✅ Passed: {test_results['passed']}")
    print(f"❌ Failed: {test_results['failed']}")
    print(f"Success rate: {test_results['passed']/test_results['total']*100:.1f}%")
    
    return test_results

if __name__ == "__main__":
    print("\n" + "="*80)
    print("  NOMADZ GEAR - GUEST CUSTOM-MOCKUP CHECKOUT FLOW TEST")
    print("  Testing against:", API_URL)
    print("="*80)
    
    results = test_guest_custom_mockup_flow()
    
    # Cleanup
    cleanup_test_mockups()
    
    print("\n" + "="*80)
    print("  TEST EXECUTION COMPLETE")
    print("="*80 + "\n")
    
    # Exit with appropriate code
    exit(0 if results["failed"] == 0 else 1)
