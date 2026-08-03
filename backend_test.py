#!/usr/bin/env python3
"""
Phase 8 Stripe Tax Integration Testing
Tests tax preview, checkout with tax, manual checkout with tax, webhooks, and admin endpoints
"""

import requests
import json
import time
from datetime import datetime

BASE_URL = "http://localhost:3000/api"
SHOP_PRODUCT_ID = "182b38d6-3522-441d-ac6a-7a32b1140d73"

# Test addresses
MO_ADDRESS = {
    "street1": "4017 Fawn Cir",
    "city": "Saint Louis",
    "state": "MO",
    "zip": "63125",
    "country": "US"
}

NY_ADDRESS = {
    "street1": "350 5th Ave",
    "city": "New York",
    "state": "NY",
    "zip": "10118",
    "country": "US"
}

def print_test(name):
    print(f"\n{'='*80}")
    print(f"TEST: {name}")
    print('='*80)

def print_result(success, message):
    status = "✅ PASS" if success else "❌ FAIL"
    print(f"{status}: {message}")

def print_json(data, title="Response"):
    print(f"\n{title}:")
    print(json.dumps(data, indent=2))

# Admin login helper
def admin_login():
    """Login as admin and return cookie"""
    resp = requests.post(f"{BASE_URL}/admin/login", json={
        "username": "nomadzgear",
        "password": "Miray2026!"
    })
    if resp.status_code == 200:
        return resp.cookies
    return None

# Test 1: Tax Preview - Happy Path (MO address)
def test_tax_preview_happy_path():
    print_test("1. Tax Preview - Happy Path (MO address)")
    
    payload = {
        "items": [{
            "type": "shop",
            "shopProductId": SHOP_PRODUCT_ID,
            "colorId": "white",
            "size": "M",
            "quantity": 1,
            "quote": {
                "subtotal": 25,
                "unitPrice": 25
            }
        }],
        "address": MO_ADDRESS
    }
    
    resp = requests.post(f"{BASE_URL}/tax/preview", json=payload)
    print(f"Status: {resp.status_code}")
    
    if resp.status_code == 200:
        data = resp.json()
        print_json(data)
        
        # Verify required fields
        checks = [
            (data.get('ok') == True, "ok is true"),
            (data.get('ready') == True, "ready is true"),
            (data.get('currency') == 'usd', "currency is usd"),
            (data.get('subtotal') == 25, f"subtotal is 25 (got {data.get('subtotal')})"),
            (data.get('discount') == 0, f"discount is 0 (got {data.get('discount')})"),
            (data.get('shipping') == 0, f"shipping is 0 (got {data.get('shipping')})"),
            ('tax' in data, "tax field present"),
            (data.get('tax') >= 0, f"tax is >= 0 (got {data.get('tax')})"),
            ('total' in data, "total field present"),
            ('calculationId' in data, "calculationId present"),
            (str(data.get('calculationId', '')).startswith('taxcalc_'), f"calculationId starts with taxcalc_ (got {data.get('calculationId')})"),
            ('location' in data, "location present"),
            (data.get('location', {}).get('country') == 'US', "location.country is US"),
            (data.get('location', {}).get('state') == 'MO', "location.state is MO"),
            ('breakdown' in data, "breakdown present"),
        ]
        
        for check, msg in checks:
            print_result(check, msg)
        
        print(f"\n📊 Tax Amount: ${data.get('tax', 0)}")
        print(f"📊 Total: ${data.get('total', 0)}")
        print(f"📊 Calculation ID: {data.get('calculationId')}")
        
        return all(check for check, _ in checks)
    else:
        print_result(False, f"Expected 200, got {resp.status_code}")
        print(resp.text)
        return False

# Test 2: Tax Preview - With Shipping Quote
def test_tax_preview_with_shipping():
    print_test("2. Tax Preview - With Shipping Quote")
    
    # First get a shipping quote
    print("Step 1: Get shipping quote...")
    shipping_payload = {
        "items": [{
            "type": "shop",
            "shopProductId": SHOP_PRODUCT_ID,
            "colorId": "white",
            "size": "M",
            "quantity": 1
        }],
        "address": MO_ADDRESS
    }
    
    ship_resp = requests.post(f"{BASE_URL}/shipping/rates", json=shipping_payload)
    print(f"Shipping rates status: {ship_resp.status_code}")
    
    if ship_resp.status_code != 200:
        print_result(False, f"Failed to get shipping rates: {ship_resp.status_code}")
        print(ship_resp.text)
        return False
    
    ship_data = ship_resp.json()
    rates = ship_data.get('rates', [])
    if not rates:
        print_result(False, "No shipping rates returned")
        return False
    
    quote_id = rates[0].get('quoteId')
    shipping_cost = rates[0].get('customerAmount', 0)
    print(f"Got quote ID: {quote_id}, shipping cost: ${shipping_cost}")
    
    # Now get tax preview with shipping
    print("\nStep 2: Get tax preview with shipping...")
    tax_payload = {
        "items": [{
            "type": "shop",
            "shopProductId": SHOP_PRODUCT_ID,
            "colorId": "white",
            "size": "M",
            "quantity": 1,
            "quote": {
                "subtotal": 25,
                "unitPrice": 25
            }
        }],
        "address": MO_ADDRESS,
        "shippingQuoteId": quote_id
    }
    
    resp = requests.post(f"{BASE_URL}/tax/preview", json=tax_payload)
    print(f"Status: {resp.status_code}")
    
    if resp.status_code == 200:
        data = resp.json()
        print_json(data)
        
        checks = [
            (data.get('ok') == True, "ok is true"),
            (data.get('ready') == True, "ready is true"),
            (data.get('shipping') > 0, f"shipping > 0 (got ${data.get('shipping')})"),
            (abs(data.get('shipping', 0) - shipping_cost) < 0.01, f"shipping matches quote (expected ${shipping_cost}, got ${data.get('shipping')})"),
            ('calculationId' in data, "calculationId present"),
            (str(data.get('calculationId', '')).startswith('taxcalc_'), "calculationId starts with taxcalc_"),
        ]
        
        # Verify total = subtotal + shipping + tax - discount
        expected_total = data.get('subtotal', 0) + data.get('shipping', 0) + data.get('tax', 0) - data.get('discount', 0)
        actual_total = data.get('total', 0)
        checks.append((abs(expected_total - actual_total) < 0.01, f"total matches calculation (expected ${expected_total:.2f}, got ${actual_total:.2f})"))
        
        for check, msg in checks:
            print_result(check, msg)
        
        print(f"\n📊 Subtotal: ${data.get('subtotal', 0)}")
        print(f"📊 Shipping: ${data.get('shipping', 0)}")
        print(f"📊 Tax: ${data.get('tax', 0)}")
        print(f"📊 Total: ${data.get('total', 0)}")
        
        return all(check for check, _ in checks)
    else:
        print_result(False, f"Expected 200, got {resp.status_code}")
        print(resp.text)
        return False

# Test 3: Tax Preview - Incomplete Address
def test_tax_preview_incomplete_address():
    print_test("3. Tax Preview - Incomplete Address")
    
    payload = {
        "items": [{
            "type": "shop",
            "shopProductId": SHOP_PRODUCT_ID,
            "colorId": "white",
            "size": "M",
            "quantity": 1,
            "quote": {
                "subtotal": 25,
                "unitPrice": 25
            }
        }],
        "address": {
            "street1": "",
            "state": "MO"
        }
    }
    
    resp = requests.post(f"{BASE_URL}/tax/preview", json=payload)
    print(f"Status: {resp.status_code}")
    
    if resp.status_code == 200:
        data = resp.json()
        print_json(data)
        
        checks = [
            (data.get('ok') == False, "ok is false"),
            (data.get('ready') == False, "ready is false"),
            ('reason' in data, "reason field present"),
            ('address' in data.get('reason', '').lower() or 'complete' in data.get('reason', '').lower(), 
             f"reason mentions address/complete (got: {data.get('reason')})"),
        ]
        
        for check, msg in checks:
            print_result(check, msg)
        
        return all(check for check, _ in checks)
    else:
        print_result(False, f"Expected 200, got {resp.status_code}")
        print(resp.text)
        return False

# Test 4: Tax Preview - Out of State (NY)
def test_tax_preview_out_of_state():
    print_test("4. Tax Preview - Out of State (NY)")
    
    payload = {
        "items": [{
            "type": "shop",
            "shopProductId": SHOP_PRODUCT_ID,
            "colorId": "white",
            "size": "M",
            "quantity": 1,
            "quote": {
                "subtotal": 25,
                "unitPrice": 25
            }
        }],
        "address": NY_ADDRESS
    }
    
    resp = requests.post(f"{BASE_URL}/tax/preview", json=payload)
    print(f"Status: {resp.status_code}")
    
    if resp.status_code == 200:
        data = resp.json()
        print_json(data)
        
        checks = [
            (data.get('ok') == True, "ok is true"),
            (data.get('ready') == True, "ready is true"),
            (data.get('location', {}).get('state') == 'NY', f"location.state is NY (got {data.get('location', {}).get('state')})"),
            ('calculationId' in data, "calculationId present"),
            (str(data.get('calculationId', '')).startswith('taxcalc_'), f"calculationId starts with taxcalc_ (got {data.get('calculationId')})"),
            (data.get('tax') >= 0, f"tax >= 0 (got ${data.get('tax')}) - both 0 and >0 are valid"),
        ]
        
        for check, msg in checks:
            print_result(check, msg)
        
        print(f"\n📊 Tax Amount: ${data.get('tax', 0)} (0 = no NY registration, >0 = has NY registration)")
        print(f"📊 Location: {data.get('location')}")
        
        return all(check for check, _ in checks)
    else:
        print_result(False, f"Expected 200, got {resp.status_code}")
        print(resp.text)
        return False

# Test 5: Tax Preview - With Coupon
def test_tax_preview_with_coupon():
    print_test("5. Tax Preview - With Coupon (WELCOME10)")
    
    payload = {
        "items": [{
            "type": "shop",
            "shopProductId": SHOP_PRODUCT_ID,
            "colorId": "white",
            "size": "M",
            "quantity": 1,
            "quote": {
                "subtotal": 25,
                "unitPrice": 25
            }
        }],
        "address": MO_ADDRESS,
        "couponCode": "WELCOME10"
    }
    
    resp = requests.post(f"{BASE_URL}/tax/preview", json=payload)
    print(f"Status: {resp.status_code}")
    
    if resp.status_code == 200:
        data = resp.json()
        print_json(data)
        
        expected_discount = 2.5  # 10% of $25
        
        checks = [
            (data.get('ok') == True, "ok is true"),
            (data.get('ready') == True, "ready is true"),
            (data.get('discount') == expected_discount, f"discount is ${expected_discount} (got ${data.get('discount')})"),
            ('calculationId' in data, "calculationId present"),
            (str(data.get('calculationId', '')).startswith('taxcalc_'), "calculationId starts with taxcalc_"),
        ]
        
        for check, msg in checks:
            print_result(check, msg)
        
        print(f"\n📊 Subtotal: ${data.get('subtotal', 0)}")
        print(f"📊 Discount: ${data.get('discount', 0)}")
        print(f"📊 Tax: ${data.get('tax', 0)} (computed on discounted base)")
        print(f"📊 Total: ${data.get('total', 0)}")
        
        return all(check for check, _ in checks)
    else:
        print_result(False, f"Expected 200, got {resp.status_code}")
        print(resp.text)
        return False

# Test 6: Stripe Checkout Session - Shop item with Stripe Tax
def test_stripe_checkout_with_tax():
    print_test("6. Stripe Checkout Session - Shop item with Stripe Tax")
    
    # First get a shipping quote
    print("Step 1: Get shipping quote...")
    shipping_payload = {
        "items": [{
            "type": "shop",
            "shopProductId": SHOP_PRODUCT_ID,
            "colorId": "white",
            "size": "M",
            "quantity": 1
        }],
        "address": MO_ADDRESS
    }
    
    ship_resp = requests.post(f"{BASE_URL}/shipping/rates", json=shipping_payload)
    if ship_resp.status_code != 200:
        print_result(False, f"Failed to get shipping rates: {ship_resp.status_code}")
        return False
    
    ship_data = ship_resp.json()
    rates = ship_data.get('rates', [])
    if not rates:
        print_result(False, "No shipping rates returned")
        return False
    
    quote_id = rates[0].get('quoteId')
    shipping_cost = rates[0].get('customerAmount', 0)
    print(f"Got quote ID: {quote_id}, shipping cost: ${shipping_cost}")
    
    # Create Stripe checkout session
    print("\nStep 2: Create Stripe checkout session...")
    checkout_payload = {
        "items": [{
            "type": "shop",
            "shopProductId": SHOP_PRODUCT_ID,
            "colorId": "white",
            "size": "M",
            "quantity": 1
        }],
        "contact": {
            "name": "Sarah Johnson",
            "email": "sarah.johnson@example.com",
            "phone": "555-0123"
        },
        "delivery": {
            "needsShipping": True,
            "shippingAddress": MO_ADDRESS,
            "shippingQuoteId": quote_id
        }
    }
    
    resp = requests.post(f"{BASE_URL}/checkout/stripe", json=checkout_payload)
    print(f"Status: {resp.status_code}")
    
    if resp.status_code == 200:
        data = resp.json()
        print_json(data)
        
        checks = [
            ('url' in data, "url field present"),
            (str(data.get('url', '')).startswith('https://checkout.stripe.com/'), 
             f"url starts with https://checkout.stripe.com/ (got {data.get('url', '')[:50]}...)"),
            ('orderCode' in data, "orderCode present"),
        ]
        
        for check, msg in checks:
            print_result(check, msg)
        
        # Verify order in database
        print("\nStep 3: Verify order in database...")
        order_code = data.get('orderCode')
        
        import pymongo
        client = pymongo.MongoClient('mongodb://localhost:27017')
        db = client['nomadz_gear']
        order = db.orders.find_one({'code': order_code})
        
        if order:
            print_json({
                'code': order.get('code'),
                'method': order.get('method'),
                'status': order.get('status'),
                'automaticTaxEnabled': order.get('automaticTaxEnabled'),
                'stripeCustomerId': order.get('stripeCustomerId'),
                'stripeSessionId': order.get('stripeSessionId'),
                'tax': order.get('tax'),
                'totals': order.get('totals')
            }, "Order in DB")
            
            db_checks = [
                (order.get('automaticTaxEnabled') == True, f"automaticTaxEnabled is true (got {order.get('automaticTaxEnabled')})"),
                (str(order.get('stripeCustomerId', '')).startswith('cus_'), 
                 f"stripeCustomerId starts with cus_ (got {order.get('stripeCustomerId')})"),
                (str(order.get('stripeSessionId', '')).startswith('cs_'), 
                 f"stripeSessionId starts with cs_ (got {order.get('stripeSessionId')})"),
                (order.get('tax') is None, f"tax is null (webhook will fill) (got {order.get('tax')})"),
                (order.get('totals', {}).get('subtotal') == 25, 
                 f"totals.subtotal is 25 (got {order.get('totals', {}).get('subtotal')})"),
                (abs(order.get('totals', {}).get('shipping', 0) - shipping_cost) < 0.01, 
                 f"totals.shipping matches quote (expected ${shipping_cost}, got ${order.get('totals', {}).get('shipping')})"),
            ]
            
            for check, msg in db_checks:
                print_result(check, msg)
            
            checks.extend(db_checks)
        else:
            print_result(False, f"Order {order_code} not found in database")
            return False
        
        return all(check for check, _ in checks)
    else:
        print_result(False, f"Expected 200, got {resp.status_code}")
        print(resp.text)
        return False

# Test 7: Stripe Checkout Session - Local Pickup
def test_stripe_checkout_local_pickup():
    print_test("7. Stripe Checkout Session - Local Pickup")
    
    checkout_payload = {
        "items": [{
            "type": "shop",
            "shopProductId": SHOP_PRODUCT_ID,
            "colorId": "black",
            "size": "L",
            "quantity": 1,
            "pickup": True
        }],
        "contact": {
            "name": "Michael Chen",
            "email": "michael.chen@example.com",
            "phone": "555-0456"
        },
        "delivery": {
            "needsShipping": False,
            "needsPickup": True,
            "pickup": True,
            "pickupMethod": "porch"
        }
    }
    
    resp = requests.post(f"{BASE_URL}/checkout/stripe", json=checkout_payload)
    print(f"Status: {resp.status_code}")
    
    if resp.status_code == 200:
        data = resp.json()
        print_json(data)
        
        checks = [
            ('url' in data, "url field present"),
            (str(data.get('url', '')).startswith('https://checkout.stripe.com/'), "url is Stripe checkout URL"),
            ('orderCode' in data, "orderCode present"),
        ]
        
        # Verify order in database
        order_code = data.get('orderCode')
        
        import pymongo
        client = pymongo.MongoClient('mongodb://localhost:27017')
        db = client['nomadz_gear']
        order = db.orders.find_one({'code': order_code})
        
        if order:
            print_json({
                'code': order.get('code'),
                'deliveryMethod': order.get('deliveryMethod'),
                'automaticTaxEnabled': order.get('automaticTaxEnabled'),
                'totals': order.get('totals')
            }, "Order in DB")
            
            db_checks = [
                (order.get('deliveryMethod') == 'local_pickup', 
                 f"deliveryMethod is local_pickup (got {order.get('deliveryMethod')})"),
                (order.get('totals', {}).get('shipping') == 0, 
                 f"totals.shipping is 0 (got {order.get('totals', {}).get('shipping')})"),
                (order.get('automaticTaxEnabled') == True, 
                 f"automaticTaxEnabled is true (got {order.get('automaticTaxEnabled')})"),
            ]
            
            for check, msg in db_checks:
                print_result(check, msg)
            
            checks.extend(db_checks)
        else:
            print_result(False, f"Order {order_code} not found in database")
            return False
        
        for check, msg in checks:
            print_result(check, msg)
        
        return all(check for check, _ in checks)
    else:
        print_result(False, f"Expected 200, got {resp.status_code}")
        print(resp.text)
        return False

# Test 8: Manual Checkout - Venmo with Stripe Tax
def test_manual_checkout_with_tax():
    print_test("8. Manual Checkout - Venmo with Stripe Tax")
    
    # First get a shipping quote
    print("Step 1: Get shipping quote...")
    shipping_payload = {
        "items": [{
            "type": "shop",
            "shopProductId": SHOP_PRODUCT_ID,
            "colorId": "white",
            "size": "M",
            "quantity": 1
        }],
        "address": MO_ADDRESS
    }
    
    ship_resp = requests.post(f"{BASE_URL}/shipping/rates", json=shipping_payload)
    if ship_resp.status_code != 200:
        print_result(False, f"Failed to get shipping rates: {ship_resp.status_code}")
        return False
    
    ship_data = ship_resp.json()
    rates = ship_data.get('rates', [])
    if not rates:
        print_result(False, "No shipping rates returned")
        return False
    
    quote_id = rates[0].get('quoteId')
    shipping_cost = rates[0].get('customerAmount', 0)
    print(f"Got quote ID: {quote_id}, shipping cost: ${shipping_cost}")
    
    # Create manual checkout
    print("\nStep 2: Create manual checkout with Venmo...")
    checkout_payload = {
        "items": [{
            "type": "shop",
            "shopProductId": SHOP_PRODUCT_ID,
            "colorId": "white",
            "size": "M",
            "quantity": 1
        }],
        "contact": {
            "name": "Emily Rodriguez",
            "email": "emily.rodriguez@example.com",
            "phone": "555-0789"
        },
        "method": "venmo",
        "confirmationCode": "VN-20260802-12345",
        "delivery": {
            "needsShipping": True,
            "shippingAddress": MO_ADDRESS,
            "shippingQuoteId": quote_id
        }
    }
    
    resp = requests.post(f"{BASE_URL}/checkout/manual", json=checkout_payload)
    print(f"Status: {resp.status_code}")
    
    if resp.status_code == 200:
        data = resp.json()
        print_json(data)
        
        checks = [
            ('orderCode' in data, "orderCode present"),
            ('status' in data, "status present"),
            (data.get('status') == 'pending_verification', 
             f"status is pending_verification (got {data.get('status')})"),
            ('tax' in data, "tax field present"),
            (data.get('tax') >= 0, f"tax >= 0 (got ${data.get('tax')})"),
            ('total' in data, "total field present"),
        ]
        
        # Verify order in database
        print("\nStep 3: Verify order in database...")
        order_code = data.get('orderCode')
        
        import pymongo
        client = pymongo.MongoClient('mongodb://localhost:27017')
        db = client['nomadz_gear']
        order = db.orders.find_one({'code': order_code})
        
        if order:
            print_json({
                'code': order.get('code'),
                'method': order.get('method'),
                'status': order.get('status'),
                'automaticTaxEnabled': order.get('automaticTaxEnabled'),
                'tax': order.get('tax'),
                'totals': order.get('totals')
            }, "Order in DB")
            
            db_checks = [
                (order.get('automaticTaxEnabled') == True, 
                 f"automaticTaxEnabled is true (got {order.get('automaticTaxEnabled')})"),
                (str(order.get('tax', {}).get('calculationId', '')).startswith('taxcalc_'), 
                 f"tax.calculationId starts with taxcalc_ (got {order.get('tax', {}).get('calculationId')})"),
                (order.get('tax', {}).get('customerTaxLocation', {}).get('country') == 'US', 
                 "tax.customerTaxLocation.country is US"),
                (order.get('tax', {}).get('customerTaxLocation', {}).get('state') == 'MO', 
                 "tax.customerTaxLocation.state is MO"),
                (order.get('tax', {}).get('customerTaxLocation', {}).get('city') == 'Saint Louis', 
                 "tax.customerTaxLocation.city is Saint Louis"),
                (order.get('tax', {}).get('customerTaxLocation', {}).get('postal_code') == '63125', 
                 "tax.customerTaxLocation.postal_code is 63125"),
                ('subtotal' in order.get('totals', {}), "totals.subtotal present"),
                ('discount' in order.get('totals', {}), "totals.discount present"),
                ('shipping' in order.get('totals', {}), "totals.shipping present"),
                ('tax' in order.get('totals', {}), "totals.tax present"),
                ('total' in order.get('totals', {}), "totals.total present"),
            ]
            
            # Verify total calculation
            totals = order.get('totals', {})
            expected_total = totals.get('subtotal', 0) - totals.get('discount', 0) + totals.get('shipping', 0) + totals.get('tax', 0)
            actual_total = totals.get('total', 0)
            db_checks.append((abs(expected_total - actual_total) < 0.01, 
                            f"totals.total = subtotal - discount + shipping + tax (expected ${expected_total:.2f}, got ${actual_total:.2f})"))
            
            for check, msg in db_checks:
                print_result(check, msg)
            
            print(f"\n📊 Subtotal: ${totals.get('subtotal', 0)}")
            print(f"📊 Discount: ${totals.get('discount', 0)}")
            print(f"📊 Shipping: ${totals.get('shipping', 0)}")
            print(f"📊 Tax: ${totals.get('tax', 0)}")
            print(f"📊 Total: ${totals.get('total', 0)}")
            print(f"📊 Tax Calculation ID: {order.get('tax', {}).get('calculationId')}")
            
            checks.extend(db_checks)
        else:
            print_result(False, f"Order {order_code} not found in database")
            return False
        
        for check, msg in checks:
            print_result(check, msg)
        
        return all(check for check, _ in checks)
    else:
        print_result(False, f"Expected 200, got {resp.status_code}")
        print(resp.text)
        return False

# Test 8b: Manual Checkout - Invalid shipping quote
def test_manual_checkout_invalid_quote():
    print_test("8b. Manual Checkout - Invalid Shipping Quote")
    
    checkout_payload = {
        "items": [{
            "type": "shop",
            "shopProductId": SHOP_PRODUCT_ID,
            "colorId": "white",
            "size": "M",
            "quantity": 1
        }],
        "contact": {
            "name": "Test User",
            "email": "test@example.com"
        },
        "method": "venmo",
        "confirmationCode": "VN-TEST",
        "delivery": {
            "needsShipping": True,
            "shippingAddress": MO_ADDRESS,
            "shippingQuoteId": "bogus-quote-id"
        }
    }
    
    resp = requests.post(f"{BASE_URL}/checkout/manual", json=checkout_payload)
    print(f"Status: {resp.status_code}")
    
    checks = [
        (resp.status_code == 409, f"Status is 409 (got {resp.status_code})"),
    ]
    
    if resp.status_code == 409:
        data = resp.json()
        print_json(data)
        checks.append(('error' in data, "error field present"))
    
    for check, msg in checks:
        print_result(check, msg)
    
    return all(check for check, _ in checks)

# Test 9: Custom Design Checkout - Regression
def test_custom_design_checkout_regression():
    print_test("9. Custom Design Checkout - Regression")
    
    checkout_payload = {
        "items": [{
            "id": "c1",
            "productId": "tshirt",
            "productName": "Custom T-Shirt",
            "colorId": "black",
            "colorName": "Black",
            "colorHex": "#000000",
            "size": "L",
            "quantity": 2,
            "printSize": "medium",
            "designCount": 1,
            "locations": 1,
            "location": "Front",
            "rush": False,
            "pickup": False,
            "frontLayers": [{
                "id": "l1",
                "dataUrl": "data:image/png;base64,iVBORw0KGgo=",
                "width": 100,
                "height": 100,
                "scale": 1,
                "x": 0,
                "y": 0,
                "rotation": 0
            }]
        }],
        "contact": {
            "name": "Lucas Martinez",
            "email": "lucas@example.com"
        },
        "delivery": {
            "needsShipping": True,
            "shippingAddress": MO_ADDRESS,
            "shippingCost": 10,
            "pickup": False
        }
    }
    
    resp = requests.post(f"{BASE_URL}/checkout/stripe", json=checkout_payload)
    print(f"Status: {resp.status_code}")
    
    if resp.status_code == 200:
        data = resp.json()
        print_json(data)
        
        checks = [
            ('url' in data, "url field present"),
            (str(data.get('url', '')).startswith('https://checkout.stripe.com/'), "url is Stripe checkout URL"),
            ('orderCode' in data, "orderCode present"),
        ]
        
        # Verify order has automaticTaxEnabled
        order_code = data.get('orderCode')
        
        import pymongo
        client = pymongo.MongoClient('mongodb://localhost:27017')
        db = client['nomadz_gear']
        order = db.orders.find_one({'code': order_code})
        
        if order:
            db_checks = [
                (order.get('automaticTaxEnabled') == True, 
                 f"automaticTaxEnabled is true (got {order.get('automaticTaxEnabled')})"),
            ]
            
            for check, msg in db_checks:
                print_result(check, msg)
            
            checks.extend(db_checks)
        
        for check, msg in checks:
            print_result(check, msg)
        
        return all(check for check, _ in checks)
    else:
        print_result(False, f"Expected 200, got {resp.status_code}")
        print(resp.text)
        return False

# Test 10: Admin Tax Endpoints - Unauthorized
def test_admin_tax_endpoints_unauth():
    print_test("10. Admin Tax Endpoints - Unauthorized")
    
    # Test /admin/tax/status without auth
    print("Test 10a: GET /admin/tax/status without auth")
    resp1 = requests.get(f"{BASE_URL}/admin/tax/status")
    print(f"Status: {resp1.status_code}")
    check1 = (resp1.status_code == 401, f"Status is 401 (got {resp1.status_code})")
    print_result(check1[0], check1[1])
    
    # Test /admin/tax/report without auth
    print("\nTest 10b: GET /admin/tax/report without auth")
    resp2 = requests.get(f"{BASE_URL}/admin/tax/report")
    print(f"Status: {resp2.status_code}")
    check2 = (resp2.status_code == 401, f"Status is 401 (got {resp2.status_code})")
    print_result(check2[0], check2[1])
    
    return check1[0] and check2[0]

# Test 11: Stripe Webhook Smoke Test
def test_stripe_webhook_smoke():
    print_test("11. Stripe Webhook Smoke Test")
    
    # Test with ping event
    print("Test 11a: POST webhook with ping event (no signature)")
    webhook_payload = {
        "id": "evt_test_123",
        "type": "ping",
        "data": {
            "object": {}
        }
    }
    
    resp1 = requests.post(f"{BASE_URL}/webhooks/stripe", json=webhook_payload)
    print(f"Status: {resp1.status_code}")
    
    checks = []
    if resp1.status_code == 200:
        data1 = resp1.json()
        print_json(data1)
        checks.append((data1.get('ok') == True, f"ok is true (got {data1.get('ok')})"))
    else:
        checks.append((False, f"Expected 200, got {resp1.status_code}"))
    
    # Test idempotency - send same event again
    print("\nTest 11b: POST same event again (idempotency check)")
    resp2 = requests.post(f"{BASE_URL}/webhooks/stripe", json=webhook_payload)
    print(f"Status: {resp2.status_code}")
    
    if resp2.status_code == 200:
        data2 = resp2.json()
        print_json(data2)
        checks.append((data2.get('ok') == True, "ok is true"))
        checks.append((data2.get('duplicate') == True, f"duplicate is true (got {data2.get('duplicate')})"))
    else:
        checks.append((False, f"Expected 200, got {resp2.status_code}"))
    
    for check, msg in checks:
        print_result(check, msg)
    
    return all(check for check, _ in checks)

# Test 12: Regression - Shipping Status
def test_shipping_status_regression():
    print_test("12. Regression - Shipping Status")
    
    resp = requests.get(f"{BASE_URL}/shipping/status")
    print(f"Status: {resp.status_code}")
    
    if resp.status_code == 200:
        data = resp.json()
        print_json(data)
        
        checks = [
            (data.get('provider') == 'shippo', f"provider is shippo (got {data.get('provider')})"),
            (data.get('configured') == True, f"configured is true (got {data.get('configured')})"),
            (data.get('mockAllowed') == False, f"mockAllowed is false (got {data.get('mockAllowed')})"),
            (data.get('senderConfigured') == True, f"senderConfigured is true (got {data.get('senderConfigured')})"),
        ]
        
        for check, msg in checks:
            print_result(check, msg)
        
        return all(check for check, _ in checks)
    else:
        print_result(False, f"Expected 200, got {resp.status_code}")
        print(resp.text)
        return False

# Test 13: Regression - Shipping Rates
def test_shipping_rates_regression():
    print_test("13. Regression - Shipping Rates")
    
    payload = {
        "items": [{
            "type": "shop",
            "shopProductId": SHOP_PRODUCT_ID,
            "colorId": "white",
            "size": "M",
            "quantity": 1
        }],
        "address": MO_ADDRESS
    }
    
    resp = requests.post(f"{BASE_URL}/shipping/rates", json=payload)
    print(f"Status: {resp.status_code}")
    
    if resp.status_code == 200:
        data = resp.json()
        print_json(data)
        
        checks = [
            ('rates' in data, "rates field present"),
            (len(data.get('rates', [])) > 0, f"rates array has items (got {len(data.get('rates', []))} rates)"),
        ]
        
        if data.get('rates'):
            rate = data['rates'][0]
            checks.extend([
                ('quoteId' in rate, "rate has quoteId"),
                ('carrier' in rate, "rate has carrier"),
                ('service' in rate, "rate has service"),
                ('customerAmount' in rate, "rate has customerAmount"),
            ])
            
            print(f"\n📊 First rate: {rate.get('carrier')} {rate.get('service')} - ${rate.get('customerAmount')}")
        
        for check, msg in checks:
            print_result(check, msg)
        
        return all(check for check, _ in checks)
    else:
        print_result(False, f"Expected 200, got {resp.status_code}")
        print(resp.text)
        return False

# Test 14: Fingerprint Regression
def test_fingerprint_regression():
    print_test("14. Fingerprint Regression - Same cart+address twice")
    
    # Get shipping quote
    print("Step 1: Get shipping quote...")
    shipping_payload = {
        "items": [{
            "type": "shop",
            "shopProductId": SHOP_PRODUCT_ID,
            "colorId": "white",
            "size": "M",
            "quantity": 1
        }],
        "address": MO_ADDRESS
    }
    
    ship_resp = requests.post(f"{BASE_URL}/shipping/rates", json=shipping_payload)
    if ship_resp.status_code != 200:
        print_result(False, f"Failed to get shipping rates: {ship_resp.status_code}")
        return False
    
    ship_data = ship_resp.json()
    rates = ship_data.get('rates', [])
    if not rates:
        print_result(False, "No shipping rates returned")
        return False
    
    quote_id = rates[0].get('quoteId')
    print(f"Got quote ID: {quote_id}")
    
    # Create checkout with this quote
    print("\nStep 2: Create first checkout...")
    checkout_payload = {
        "items": [{
            "type": "shop",
            "shopProductId": SHOP_PRODUCT_ID,
            "colorId": "white",
            "size": "M",
            "quantity": 1
        }],
        "contact": {
            "name": "Test User 1",
            "email": "test1@example.com"
        },
        "delivery": {
            "needsShipping": True,
            "shippingAddress": MO_ADDRESS,
            "shippingQuoteId": quote_id
        }
    }
    
    resp1 = requests.post(f"{BASE_URL}/checkout/stripe", json=checkout_payload)
    print(f"First checkout status: {resp1.status_code}")
    
    if resp1.status_code != 200:
        print_result(False, f"First checkout failed: {resp1.status_code}")
        print(resp1.text)
        return False
    
    # Create second checkout with SAME cart+address (should NOT get 409)
    print("\nStep 3: Create second checkout with same cart+address...")
    checkout_payload2 = {
        "items": [{
            "type": "shop",
            "shopProductId": SHOP_PRODUCT_ID,
            "colorId": "white",
            "size": "M",
            "quantity": 1
        }],
        "contact": {
            "name": "Test User 2",
            "email": "test2@example.com"
        },
        "delivery": {
            "needsShipping": True,
            "shippingAddress": MO_ADDRESS,
            "shippingQuoteId": quote_id
        }
    }
    
    resp2 = requests.post(f"{BASE_URL}/checkout/stripe", json=checkout_payload2)
    print(f"Second checkout status: {resp2.status_code}")
    
    checks = [
        (resp1.status_code == 200, f"First checkout succeeded (got {resp1.status_code})"),
        (resp2.status_code == 200, f"Second checkout succeeded (got {resp2.status_code}) - no false 409"),
    ]
    
    if resp2.status_code == 200:
        data2 = resp2.json()
        checks.append(('url' in data2, "Second checkout returned URL"))
    else:
        print(resp2.text)
    
    for check, msg in checks:
        print_result(check, msg)
    
    return all(check for check, _ in checks)

# Main test runner
def main():
    print("\n" + "="*80)
    print("PHASE 8 STRIPE TAX INTEGRATION TESTING")
    print("="*80)
    
    results = {}
    
    # Run all tests
    results['1. Tax Preview - Happy Path'] = test_tax_preview_happy_path()
    results['2. Tax Preview - With Shipping'] = test_tax_preview_with_shipping()
    results['3. Tax Preview - Incomplete Address'] = test_tax_preview_incomplete_address()
    results['4. Tax Preview - Out of State'] = test_tax_preview_out_of_state()
    results['5. Tax Preview - With Coupon'] = test_tax_preview_with_coupon()
    results['6. Stripe Checkout - With Tax'] = test_stripe_checkout_with_tax()
    results['7. Stripe Checkout - Local Pickup'] = test_stripe_checkout_local_pickup()
    results['8. Manual Checkout - Venmo with Tax'] = test_manual_checkout_with_tax()
    results['8b. Manual Checkout - Invalid Quote'] = test_manual_checkout_invalid_quote()
    results['9. Custom Design Checkout - Regression'] = test_custom_design_checkout_regression()
    results['10. Admin Tax Endpoints - Unauth'] = test_admin_tax_endpoints_unauth()
    results['11. Stripe Webhook Smoke Test'] = test_stripe_webhook_smoke()
    results['12. Regression - Shipping Status'] = test_shipping_status_regression()
    results['13. Regression - Shipping Rates'] = test_shipping_rates_regression()
    results['14. Fingerprint Regression'] = test_fingerprint_regression()
    
    # Print summary
    print("\n" + "="*80)
    print("TEST SUMMARY")
    print("="*80)
    
    passed = sum(1 for v in results.values() if v)
    total = len(results)
    
    for test_name, result in results.items():
        status = "✅ PASS" if result else "❌ FAIL"
        print(f"{status}: {test_name}")
    
    print("\n" + "="*80)
    print(f"TOTAL: {passed}/{total} tests passed ({passed*100//total}%)")
    print("="*80)
    
    return passed == total

if __name__ == "__main__":
    success = main()
    exit(0 if success else 1)
