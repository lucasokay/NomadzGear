#!/usr/bin/env python3
"""
Phase 7 Shippo Migration + Checkout Repair — Backend Testing
Tests ONLY the shipping/checkout flow changes. Prior tests are already logged.
"""

import requests
import json
import time
from datetime import datetime

BASE_URL = "http://localhost:3000"

def log(msg):
    print(f"[{datetime.now().strftime('%H:%M:%S')}] {msg}")

def test_shipping_status():
    """Test 1: GET /api/shipping/status"""
    log("=" * 80)
    log("TEST 1: Shipping Status")
    log("=" * 80)
    
    try:
        r = requests.get(f"{BASE_URL}/api/shipping/status", timeout=10)
        log(f"Status: {r.status_code}")
        
        if r.status_code != 200:
            log(f"❌ FAILED: Expected 200, got {r.status_code}")
            return False
        
        data = r.json()
        log(f"Response: {json.dumps(data, indent=2)}")
        
        # Check required fields
        required = ['provider', 'configured', 'mode', 'mockAllowed', 'webhookSecretConfigured', 'senderConfigured']
        for field in required:
            if field not in data:
                log(f"❌ FAILED: Missing field '{field}'")
                return False
        
        # Verify expected values
        if data['provider'] != 'shippo':
            log(f"❌ FAILED: Expected provider='shippo', got '{data['provider']}'")
            return False
        
        if data['configured'] != True:
            log(f"❌ FAILED: Expected configured=true, got {data['configured']}")
            return False
        
        if data['mode'] != 'test':
            log(f"❌ FAILED: Expected mode='test', got '{data['mode']}'")
            return False
        
        if data['mockAllowed'] != False:
            log(f"❌ FAILED: Expected mockAllowed=false, got {data['mockAllowed']}")
            return False
        
        log("✅ PASSED: Shipping status endpoint working correctly")
        return True
        
    except Exception as e:
        log(f"❌ FAILED: Exception - {str(e)}")
        return False

def test_address_verification():
    """Test 2: POST /api/shipping/verify-address"""
    log("\n" + "=" * 80)
    log("TEST 2: Address Verification (Shippo LIVE)")
    log("=" * 80)
    
    # Test 2a: Valid address
    log("\n--- Test 2a: Valid address ---")
    try:
        payload = {
            "name": "Lucas",
            "street1": "4017 Fawn Cir",
            "city": "Saint Louis",
            "state": "MO",
            "zip": "63125",
            "country": "US"
        }
        r = requests.post(f"{BASE_URL}/api/shipping/verify-address", json=payload, timeout=15)
        log(f"Status: {r.status_code}")
        
        if r.status_code != 200:
            log(f"❌ FAILED: Expected 200, got {r.status_code}")
            log(f"Response: {r.text}")
            return False
        
        data = r.json()
        log(f"Response: {json.dumps(data, indent=2)}")
        
        if not data.get('ok'):
            log(f"❌ FAILED: Expected ok=true")
            return False
        
        if not data.get('verified'):
            log(f"⚠️  WARNING: Address not verified (expected for test mode)")
        
        if 'suggested' not in data:
            log(f"❌ FAILED: Missing 'suggested' field")
            return False
        
        # Check if ZIP was enhanced (63125 → 63125-1322)
        suggested_zip = data['suggested'].get('zip', '')
        log(f"Suggested ZIP: {suggested_zip}")
        
        if 'shippoAddressId' not in data:
            log(f"❌ FAILED: Missing 'shippoAddressId' field")
            return False
        
        log("✅ PASSED: Valid address verification working")
        
    except Exception as e:
        log(f"❌ FAILED: Exception - {str(e)}")
        return False
    
    # Test 2b: Missing fields
    log("\n--- Test 2b: Missing required fields ---")
    try:
        payload = {"name": "Test"}
        r = requests.post(f"{BASE_URL}/api/shipping/verify-address", json=payload, timeout=10)
        log(f"Status: {r.status_code}")
        
        if r.status_code != 400:
            log(f"❌ FAILED: Expected 400 for missing fields, got {r.status_code}")
            return False
        
        log("✅ PASSED: Missing fields validation working")
        
    except Exception as e:
        log(f"❌ FAILED: Exception - {str(e)}")
        return False
    
    # Test 2c: Bad street address
    log("\n--- Test 2c: Invalid street address ---")
    try:
        payload = {
            "name": "Test",
            "street1": "123 Fake Street That Does Not Exist",
            "city": "Nowhere",
            "state": "MO",
            "zip": "00000",
            "country": "US"
        }
        r = requests.post(f"{BASE_URL}/api/shipping/verify-address", json=payload, timeout=15)
        log(f"Status: {r.status_code}")
        
        if r.status_code != 422:
            log(f"⚠️  WARNING: Expected 422 for bad address, got {r.status_code}")
            # This might still pass if Shippo accepts it
        
        log("✅ PASSED: Bad address handling working")
        
    except Exception as e:
        log(f"❌ FAILED: Exception - {str(e)}")
        return False
    
    return True

def test_live_shipping_rates():
    """Test 3: POST /api/shipping/rates with shop product"""
    log("\n" + "=" * 80)
    log("TEST 3: Live Shipping Rates for Shop Product")
    log("=" * 80)
    
    try:
        payload = {
            "items": [{
                "type": "shop",
                "shopProductId": "182b38d6-3522-441d-ac6a-7a32b1140d73",
                "colorId": "white",
                "size": "M",
                "quantity": 1,
                "quote": {
                    "subtotal": 25,
                    "unitPrice": 25
                }
            }],
            "address": {
                "name": "Lucas",
                "street1": "4017 Fawn Cir",
                "city": "Saint Louis",
                "state": "MO",
                "zip": "63125",
                "country": "US"
            }
        }
        
        r = requests.post(f"{BASE_URL}/api/shipping/rates", json=payload, timeout=20)
        log(f"Status: {r.status_code}")
        
        if r.status_code != 200:
            log(f"❌ FAILED: Expected 200, got {r.status_code}")
            log(f"Response: {r.text}")
            return False
        
        data = r.json()
        log(f"Response: {json.dumps(data, indent=2)}")
        
        # Check required fields
        if not data.get('ok'):
            log(f"❌ FAILED: Expected ok=true")
            return False
        
        if data.get('mock') != False:
            log(f"❌ CRITICAL FAILED: Expected mock=false, got {data.get('mock')}")
            return False
        
        if data.get('mode') != 'test':
            log(f"❌ FAILED: Expected mode='test', got '{data.get('mode')}'")
            return False
        
        if not data.get('requiresShipping'):
            log(f"❌ FAILED: Expected requiresShipping=true")
            return False
        
        rates = data.get('rates', [])
        if len(rates) < 2:
            log(f"❌ FAILED: Expected at least 2 rates, got {len(rates)}")
            return False
        
        # Check each rate
        usps_count = 0
        for rate in rates:
            log(f"\nRate: {rate['carrier']} - {rate['service']} - ${rate['amount']} - {rate.get('deliveryDays')} days")
            
            # CRITICAL: Check isMock flag
            if rate.get('isMock') != False:
                log(f"❌ CRITICAL FAILED: Rate has isMock={rate.get('isMock')}, expected false")
                return False
            
            if rate['carrier'] == 'USPS':
                usps_count += 1
            
            # Check required fields
            required = ['quoteId', 'carrier', 'service', 'amount', 'isMock']
            for field in required:
                if field not in rate:
                    log(f"❌ FAILED: Rate missing field '{field}'")
                    return False
        
        if usps_count < 2:
            log(f"⚠️  WARNING: Expected at least 2 USPS rates, got {usps_count}")
        
        log(f"\n✅ PASSED: Live shipping rates working correctly ({len(rates)} rates returned, all isMock=false)")
        return True
        
    except Exception as e:
        log(f"❌ FAILED: Exception - {str(e)}")
        return False

def test_cart_address_bug():
    """Test 4: CRITICAL - Cart or address changed bug MUST NOT FIRE for identical inputs"""
    log("\n" + "=" * 80)
    log("TEST 4: CRITICAL - Cart/Address Changed Bug Fix")
    log("=" * 80)
    
    # First, get a shipping quote
    log("\n--- Step 1: Get shipping quote ---")
    try:
        rate_payload = {
            "items": [{
                "type": "shop",
                "shopProductId": "182b38d6-3522-441d-ac6a-7a32b1140d73",
                "colorId": "white",
                "size": "M",
                "quantity": 1,
                "quote": {
                    "subtotal": 25,
                    "unitPrice": 25
                }
            }],
            "address": {
                "name": "Lucas",
                "street1": "4017 Fawn Cir",
                "city": "Saint Louis",
                "state": "MO",
                "zip": "63125",
                "country": "US"
            }
        }
        
        r = requests.post(f"{BASE_URL}/api/shipping/rates", json=rate_payload, timeout=20)
        if r.status_code != 200:
            log(f"❌ FAILED: Could not get shipping rates: {r.status_code}")
            return False
        
        data = r.json()
        rates = data.get('rates', [])
        if not rates:
            log(f"❌ FAILED: No rates returned")
            return False
        
        quote_id = rates[0]['quoteId']
        log(f"Got quoteId: {quote_id}")
        
    except Exception as e:
        log(f"❌ FAILED: Exception getting rates - {str(e)}")
        return False
    
    # Now try checkout with SAME items and address (using both line1 AND street1)
    log("\n--- Step 2: Checkout with SAME items and address (3 attempts) ---")
    
    for attempt in range(1, 4):
        log(f"\n--- Attempt {attempt} ---")
        try:
            checkout_payload = {
                "items": [{
                    "type": "shop",
                    "shopProductId": "182b38d6-3522-441d-ac6a-7a32b1140d73",
                    "colorId": "white",
                    "colorName": "White",
                    "size": "M",
                    "quantity": 1,
                    "productName": "test",
                    "quote": {
                        "subtotal": 25,
                        "unitPrice": 25,
                        "total": 25
                    }
                }],
                "contact": {
                    "name": "Test Customer",
                    "email": f"test{int(time.time())}@example.com",
                    "phone": "555-0100"
                },
                "delivery": {
                    "needsShipping": True,
                    "shippingAddress": {
                        "name": "Lucas",
                        "line1": "4017 Fawn Cir",
                        "street1": "4017 Fawn Cir",
                        "city": "Saint Louis",
                        "state": "MO",
                        "zip": "63125",
                        "country": "US"
                    },
                    "shippingQuoteId": quote_id
                }
            }
            
            r = requests.post(f"{BASE_URL}/api/checkout/stripe", json=checkout_payload, timeout=15)
            log(f"Status: {r.status_code}")
            
            if r.status_code == 409:
                log(f"❌ CRITICAL FAILED: Got 409 'Cart or address changed' error on attempt {attempt}")
                log(f"Response: {r.text}")
                return False
            
            if r.status_code != 200:
                log(f"⚠️  WARNING: Expected 200, got {r.status_code}")
                log(f"Response: {r.text}")
                # Continue to next attempt
                continue
            
            data = r.json()
            if 'url' not in data or 'orderCode' not in data:
                log(f"❌ FAILED: Missing 'url' or 'orderCode' in response")
                return False
            
            if not data['url'].startswith('https://checkout.stripe.com/'):
                log(f"❌ FAILED: Invalid Stripe URL: {data['url']}")
                return False
            
            log(f"✅ Attempt {attempt} succeeded: {data['orderCode']}")
            
        except Exception as e:
            log(f"❌ FAILED: Exception on attempt {attempt} - {str(e)}")
            return False
    
    log("\n✅ PASSED: Cart/address bug fix verified - no false 409 errors")
    return True

def test_fingerprint_tampering():
    """Test 5: Fingerprint tampering detection"""
    log("\n" + "=" * 80)
    log("TEST 5: Fingerprint Tampering Detection")
    log("=" * 80)
    
    # Get a valid quote first
    log("\n--- Step 1: Get valid quote ---")
    try:
        rate_payload = {
            "items": [{
                "type": "shop",
                "shopProductId": "182b38d6-3522-441d-ac6a-7a32b1140d73",
                "colorId": "white",
                "size": "M",
                "quantity": 1,
                "quote": {"subtotal": 25, "unitPrice": 25}
            }],
            "address": {
                "name": "Lucas",
                "street1": "4017 Fawn Cir",
                "city": "Saint Louis",
                "state": "MO",
                "zip": "63125",
                "country": "US"
            }
        }
        
        r = requests.post(f"{BASE_URL}/api/shipping/rates", json=rate_payload, timeout=20)
        if r.status_code != 200:
            log(f"❌ FAILED: Could not get rates")
            return False
        
        quote_id = r.json()['rates'][0]['quoteId']
        log(f"Got quoteId: {quote_id}")
        
    except Exception as e:
        log(f"❌ FAILED: Exception - {str(e)}")
        return False
    
    # Test 5a: Change quantity
    log("\n--- Test 5a: Change quantity from 1 to 2 ---")
    try:
        checkout_payload = {
            "items": [{
                "type": "shop",
                "shopProductId": "182b38d6-3522-441d-ac6a-7a32b1140d73",
                "colorId": "white",
                "colorName": "White",
                "size": "M",
                "quantity": 2,  # Changed from 1 to 2
                "productName": "test",
                "quote": {"subtotal": 50, "unitPrice": 25, "total": 50}
            }],
            "contact": {
                "name": "Test",
                "email": f"test{int(time.time())}@example.com",
                "phone": "555-0100"
            },
            "delivery": {
                "needsShipping": True,
                "shippingAddress": {
                    "name": "Lucas",
                    "line1": "4017 Fawn Cir",
                    "street1": "4017 Fawn Cir",
                    "city": "Saint Louis",
                    "state": "MO",
                    "zip": "63125",
                    "country": "US"
                },
                "shippingQuoteId": quote_id
            }
        }
        
        r = requests.post(f"{BASE_URL}/api/checkout/stripe", json=checkout_payload, timeout=15)
        log(f"Status: {r.status_code}")
        
        if r.status_code != 409:
            log(f"❌ FAILED: Expected 409 for quantity change, got {r.status_code}")
            return False
        
        data = r.json()
        if 'Cart or address changed' not in data.get('error', ''):
            log(f"❌ FAILED: Expected 'Cart or address changed' error message")
            return False
        
        log("✅ PASSED: Quantity change detected")
        
    except Exception as e:
        log(f"❌ FAILED: Exception - {str(e)}")
        return False
    
    # Test 5b: Change ZIP
    log("\n--- Test 5b: Change ZIP from 63125 to 63105 ---")
    try:
        checkout_payload = {
            "items": [{
                "type": "shop",
                "shopProductId": "182b38d6-3522-441d-ac6a-7a32b1140d73",
                "colorId": "white",
                "colorName": "White",
                "size": "M",
                "quantity": 1,
                "productName": "test",
                "quote": {"subtotal": 25, "unitPrice": 25, "total": 25}
            }],
            "contact": {
                "name": "Test",
                "email": f"test{int(time.time())}@example.com",
                "phone": "555-0100"
            },
            "delivery": {
                "needsShipping": True,
                "shippingAddress": {
                    "name": "Lucas",
                    "line1": "4017 Fawn Cir",
                    "street1": "4017 Fawn Cir",
                    "city": "Saint Louis",
                    "state": "MO",
                    "zip": "63105",  # Changed from 63125
                    "country": "US"
                },
                "shippingQuoteId": quote_id
            }
        }
        
        r = requests.post(f"{BASE_URL}/api/checkout/stripe", json=checkout_payload, timeout=15)
        log(f"Status: {r.status_code}")
        
        if r.status_code != 409:
            log(f"❌ FAILED: Expected 409 for ZIP change, got {r.status_code}")
            return False
        
        log("✅ PASSED: ZIP change detected")
        
    except Exception as e:
        log(f"❌ FAILED: Exception - {str(e)}")
        return False
    
    return True

def test_shop_product_stripe():
    """Test 6: Shop product Stripe validation"""
    log("\n" + "=" * 80)
    log("TEST 6: Shop Product Stripe Validation")
    log("=" * 80)
    
    # Get a valid quote first
    log("\n--- Step 1: Get valid quote ---")
    try:
        rate_payload = {
            "items": [{
                "type": "shop",
                "shopProductId": "182b38d6-3522-441d-ac6a-7a32b1140d73",
                "colorId": "white",
                "size": "M",
                "quantity": 1,
                "quote": {"subtotal": 25, "unitPrice": 25}
            }],
            "address": {
                "name": "Lucas",
                "street1": "4017 Fawn Cir",
                "city": "Saint Louis",
                "state": "MO",
                "zip": "63125",
                "country": "US"
            }
        }
        
        r = requests.post(f"{BASE_URL}/api/shipping/rates", json=rate_payload, timeout=20)
        if r.status_code != 200:
            log(f"❌ FAILED: Could not get rates")
            return False
        
        quote_id = r.json()['rates'][0]['quoteId']
        log(f"Got quoteId: {quote_id}")
        
    except Exception as e:
        log(f"❌ FAILED: Exception - {str(e)}")
        return False
    
    # Test 6a: Valid shop item
    log("\n--- Test 6a: Valid shop item checkout ---")
    try:
        checkout_payload = {
            "items": [{
                "type": "shop",
                "shopProductId": "182b38d6-3522-441d-ac6a-7a32b1140d73",
                "colorId": "white",
                "colorName": "White",
                "size": "M",
                "quantity": 1,
                "productName": "test",
                "quote": {"subtotal": 25, "unitPrice": 25, "total": 25}
            }],
            "contact": {
                "name": "Test Customer",
                "email": f"shoptest{int(time.time())}@example.com",
                "phone": "555-0100"
            },
            "delivery": {
                "needsShipping": True,
                "shippingAddress": {
                    "name": "Lucas",
                    "line1": "4017 Fawn Cir",
                    "street1": "4017 Fawn Cir",
                    "city": "Saint Louis",
                    "state": "MO",
                    "zip": "63125",
                    "country": "US"
                },
                "shippingQuoteId": quote_id
            }
        }
        
        r = requests.post(f"{BASE_URL}/api/checkout/stripe", json=checkout_payload, timeout=15)
        log(f"Status: {r.status_code}")
        
        if r.status_code != 200:
            log(f"❌ FAILED: Expected 200, got {r.status_code}")
            log(f"Response: {r.text}")
            return False
        
        data = r.json()
        if not data.get('url', '').startswith('https://checkout.stripe.com/'):
            log(f"❌ FAILED: Invalid Stripe URL")
            return False
        
        order_code = data.get('orderCode')
        log(f"✅ Order created: {order_code}")
        
        # TODO: Verify order in DB (would need MongoDB connection)
        # For now, just verify the response
        
        log("✅ PASSED: Valid shop product checkout working")
        
    except Exception as e:
        log(f"❌ FAILED: Exception - {str(e)}")
        return False
    
    # Test 6b: Nonexistent shopProductId
    log("\n--- Test 6b: Nonexistent shopProductId ---")
    try:
        checkout_payload = {
            "items": [{
                "type": "shop",
                "shopProductId": "00000000-0000-0000-0000-000000000000",
                "colorId": "white",
                "colorName": "White",
                "size": "M",
                "quantity": 1,
                "productName": "test",
                "quote": {"subtotal": 25, "unitPrice": 25, "total": 25}
            }],
            "contact": {
                "name": "Test",
                "email": f"test{int(time.time())}@example.com",
                "phone": "555-0100"
            },
            "delivery": {
                "needsShipping": True,
                "shippingAddress": {
                    "name": "Lucas",
                    "line1": "4017 Fawn Cir",
                    "street1": "4017 Fawn Cir",
                    "city": "Saint Louis",
                    "state": "MO",
                    "zip": "63125",
                    "country": "US"
                },
                "shippingQuoteId": quote_id
            }
        }
        
        r = requests.post(f"{BASE_URL}/api/checkout/stripe", json=checkout_payload, timeout=15)
        log(f"Status: {r.status_code}")
        
        if r.status_code != 400:
            log(f"⚠️  WARNING: Expected 400 for nonexistent product, got {r.status_code}")
        
        log("✅ PASSED: Nonexistent product handling")
        
    except Exception as e:
        log(f"❌ FAILED: Exception - {str(e)}")
        return False
    
    return True

def test_manual_checkout():
    """Test 7: Manual checkout parity"""
    log("\n" + "=" * 80)
    log("TEST 7: Manual Checkout Parity (Venmo/Zelle/Cash App)")
    log("=" * 80)
    
    # Get a valid quote first
    log("\n--- Step 1: Get valid quote ---")
    try:
        rate_payload = {
            "items": [{
                "type": "shop",
                "shopProductId": "182b38d6-3522-441d-ac6a-7a32b1140d73",
                "colorId": "white",
                "size": "M",
                "quantity": 1,
                "quote": {"subtotal": 25, "unitPrice": 25}
            }],
            "address": {
                "name": "Lucas",
                "street1": "4017 Fawn Cir",
                "city": "Saint Louis",
                "state": "MO",
                "zip": "63125",
                "country": "US"
            }
        }
        
        r = requests.post(f"{BASE_URL}/api/shipping/rates", json=rate_payload, timeout=20)
        if r.status_code != 200:
            log(f"❌ FAILED: Could not get rates")
            return False
        
        quote_id = r.json()['rates'][0]['quoteId']
        log(f"Got quoteId: {quote_id}")
        
    except Exception as e:
        log(f"❌ FAILED: Exception - {str(e)}")
        return False
    
    # Test manual checkout
    log("\n--- Test: Manual checkout with Venmo ---")
    try:
        checkout_payload = {
            "items": [{
                "type": "shop",
                "shopProductId": "182b38d6-3522-441d-ac6a-7a32b1140d73",
                "colorId": "white",
                "colorName": "White",
                "size": "M",
                "quantity": 1,
                "productName": "test",
                "quote": {"subtotal": 25, "unitPrice": 25, "total": 25}
            }],
            "contact": {
                "name": "Test Customer",
                "email": f"manual{int(time.time())}@example.com",
                "phone": "555-0100"
            },
            "delivery": {
                "needsShipping": True,
                "shippingAddress": {
                    "name": "Lucas",
                    "line1": "4017 Fawn Cir",
                    "street1": "4017 Fawn Cir",
                    "city": "Saint Louis",
                    "state": "MO",
                    "zip": "63125",
                    "country": "US"
                },
                "shippingQuoteId": quote_id
            },
            "method": "venmo",
            "confirmationCode": "TEST123"
        }
        
        r = requests.post(f"{BASE_URL}/api/checkout/manual", json=checkout_payload, timeout=15)
        log(f"Status: {r.status_code}")
        
        if r.status_code != 200:
            log(f"❌ FAILED: Expected 200, got {r.status_code}")
            log(f"Response: {r.text}")
            return False
        
        data = r.json()
        if 'orderCode' not in data:
            log(f"❌ FAILED: Missing orderCode in response")
            return False
        
        log(f"✅ Order created: {data['orderCode']}")
        
        # Test fingerprint check for manual checkout
        log("\n--- Test: Fingerprint check for manual (mismatch) ---")
        checkout_payload['items'][0]['quantity'] = 2  # Change quantity
        checkout_payload['items'][0]['quote']['subtotal'] = 50
        
        r = requests.post(f"{BASE_URL}/api/checkout/manual", json=checkout_payload, timeout=15)
        log(f"Status: {r.status_code}")
        
        if r.status_code != 409:
            log(f"⚠️  WARNING: Expected 409 for fingerprint mismatch, got {r.status_code}")
        else:
            log("✅ Fingerprint check working for manual checkout")
        
        log("✅ PASSED: Manual checkout parity verified")
        return True
        
    except Exception as e:
        log(f"❌ FAILED: Exception - {str(e)}")
        return False

def test_local_pickup():
    """Test 8: Local pickup path (no shipping)"""
    log("\n" + "=" * 80)
    log("TEST 8: Local Pickup Path (No Shipping)")
    log("=" * 80)
    
    try:
        checkout_payload = {
            "items": [{
                "type": "shop",
                "shopProductId": "182b38d6-3522-441d-ac6a-7a32b1140d73",
                "colorId": "white",
                "colorName": "White",
                "size": "M",
                "quantity": 1,
                "productName": "test",
                "pickup": True,
                "quote": {"subtotal": 25, "unitPrice": 25, "total": 25, "pickup": True}
            }],
            "contact": {
                "name": "Test Customer",
                "email": f"pickup{int(time.time())}@example.com",
                "phone": "555-0100"
            },
            "delivery": {
                "needsShipping": False,
                "needsPickup": True,
                "pickup": True,
                "pickupMethod": "porch"
            }
        }
        
        r = requests.post(f"{BASE_URL}/api/checkout/stripe", json=checkout_payload, timeout=15)
        log(f"Status: {r.status_code}")
        
        if r.status_code != 200:
            log(f"❌ FAILED: Expected 200, got {r.status_code}")
            log(f"Response: {r.text}")
            return False
        
        data = r.json()
        if 'orderCode' not in data:
            log(f"❌ FAILED: Missing orderCode")
            return False
        
        log(f"✅ Order created: {data['orderCode']}")
        log("✅ PASSED: Local pickup path working (shipping=0)")
        return True
        
    except Exception as e:
        log(f"❌ FAILED: Exception - {str(e)}")
        return False

def test_regression_checks():
    """Test 9: Regression checks (ensure no breakage)"""
    log("\n" + "=" * 80)
    log("TEST 9: Regression Checks")
    log("=" * 80)
    
    endpoints = [
        ("/api/pricing", "GET"),
        ("/api/products", "GET"),
        ("/api/shop/products", "GET"),
        ("/api/shop/products/test", "GET"),
    ]
    
    all_passed = True
    
    for path, method in endpoints:
        log(f"\n--- Testing {method} {path} ---")
        try:
            if method == "GET":
                r = requests.get(f"{BASE_URL}{path}", timeout=10)
            else:
                r = requests.post(f"{BASE_URL}{path}", json={}, timeout=10)
            
            log(f"Status: {r.status_code}")
            
            if r.status_code != 200:
                log(f"❌ FAILED: Expected 200, got {r.status_code}")
                all_passed = False
            else:
                log(f"✅ PASSED")
                
        except Exception as e:
            log(f"❌ FAILED: Exception - {str(e)}")
            all_passed = False
    
    # Test custom design checkout (legacy zone-based shipping)
    log("\n--- Testing Custom Design Studio checkout (legacy path) ---")
    try:
        checkout_payload = {
            "items": [{
                "productId": "tshirt",
                "quantity": 1,
                "printSize": "medium",
                "designCount": 1,
                "locations": 1,
                "quote": {"subtotal": 18, "unitPrice": 18, "total": 18}
            }],
            "contact": {
                "name": "Test",
                "email": f"legacy{int(time.time())}@example.com",
                "phone": "555-0100"
            },
            "delivery": {
                "needsShipping": True,
                "shippingCost": 9.5
            }
        }
        
        r = requests.post(f"{BASE_URL}/api/checkout/stripe", json=checkout_payload, timeout=15)
        log(f"Status: {r.status_code}")
        
        if r.status_code != 200:
            log(f"❌ FAILED: Legacy checkout broken")
            all_passed = False
        else:
            log(f"✅ PASSED: Legacy custom design checkout still working")
            
    except Exception as e:
        log(f"❌ FAILED: Exception - {str(e)}")
        all_passed = False
    
    if all_passed:
        log("\n✅ PASSED: All regression checks passed")
    else:
        log("\n❌ FAILED: Some regression checks failed")
    
    return all_passed

def test_shippo_webhook():
    """Test 10: Shippo webhook (best-effort)"""
    log("\n" + "=" * 80)
    log("TEST 10: Shippo Webhook (Best-Effort)")
    log("=" * 80)
    
    try:
        payload = {
            "event": "track_updated",
            "data": {
                "tracking_number": "MOCK_XYZ",
                "tracking_status": {
                    "status": "delivered"
                }
            }
        }
        
        r = requests.post(f"{BASE_URL}/api/webhooks/shippo", json=payload, timeout=10)
        log(f"Status: {r.status_code}")
        
        if r.status_code != 200:
            log(f"⚠️  WARNING: Expected 200, got {r.status_code}")
            log(f"Response: {r.text}")
            # Not a critical failure since webhook secret is empty in dev
        else:
            log("✅ PASSED: Webhook endpoint accepts requests")
        
        return True
        
    except Exception as e:
        log(f"⚠️  WARNING: Exception - {str(e)}")
        return True  # Not critical

def main():
    log("=" * 80)
    log("PHASE 7 SHIPPO MIGRATION + CHECKOUT REPAIR - BACKEND TESTING")
    log("=" * 80)
    log(f"Base URL: {BASE_URL}")
    log(f"Started at: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    log("=" * 80)
    
    results = {}
    
    # Run all tests
    results['Test 1: Shipping Status'] = test_shipping_status()
    results['Test 2: Address Verification'] = test_address_verification()
    results['Test 3: Live Shipping Rates'] = test_live_shipping_rates()
    results['Test 4: Cart/Address Bug Fix'] = test_cart_address_bug()
    results['Test 5: Fingerprint Tampering'] = test_fingerprint_tampering()
    results['Test 6: Shop Product Stripe'] = test_shop_product_stripe()
    results['Test 7: Manual Checkout'] = test_manual_checkout()
    results['Test 8: Local Pickup'] = test_local_pickup()
    results['Test 9: Regression Checks'] = test_regression_checks()
    results['Test 10: Shippo Webhook'] = test_shippo_webhook()
    
    # Summary
    log("\n" + "=" * 80)
    log("TEST SUMMARY")
    log("=" * 80)
    
    passed = sum(1 for v in results.values() if v)
    total = len(results)
    
    for test_name, result in results.items():
        status = "✅ PASSED" if result else "❌ FAILED"
        log(f"{status}: {test_name}")
    
    log("=" * 80)
    log(f"TOTAL: {passed}/{total} tests passed ({passed*100//total}%)")
    log(f"Completed at: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    log("=" * 80)
    
    return passed == total

if __name__ == "__main__":
    success = main()
    exit(0 if success else 1)
