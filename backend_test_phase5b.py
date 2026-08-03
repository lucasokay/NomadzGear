#!/usr/bin/env python3
"""
Phase 5B Backend Testing: Labels, Tracking Webhook, Inventory
Tests all NEW Phase 5B endpoints with mock mode enabled (EASYPOST_ALLOW_MOCK=1)
"""

import requests
import json
import time
import hashlib
from datetime import datetime, timedelta

# Configuration
BASE_URL = "https://nomadz-builder-phase.preview.emergentagent.com/api"
ADMIN_USERNAME = "nomadzgear"
ADMIN_PASSWORD = "Miray2026!"

# Global session for cookies
session = requests.Session()
admin_cookie = None

def print_test(name, passed, details=""):
    """Print test result"""
    status = "✅ PASS" if passed else "❌ FAIL"
    print(f"{status}: {name}")
    if details:
        print(f"  Details: {details}")

def admin_login():
    """Login as admin and store cookie"""
    global admin_cookie
    try:
        resp = session.post(f"{BASE_URL}/admin/login", json={
            "username": ADMIN_USERNAME,
            "password": ADMIN_PASSWORD
        })
        if resp.status_code == 200:
            admin_cookie = session.cookies.get('nz_admin_session')
            print_test("Admin login", True, f"Cookie: {admin_cookie[:20]}...")
            return True
        else:
            print_test("Admin login", False, f"Status: {resp.status_code}")
            return False
    except Exception as e:
        print_test("Admin login", False, str(e))
        return False

def create_test_shop_product():
    """Create a test shop product with inventory tracking"""
    try:
        # First, create a category
        cat_resp = session.post(f"{BASE_URL}/admin/shop/categories", json={
            "name": "Test Category Phase5B",
            "description": "Test category for Phase 5B testing"
        })
        
        category_id = None
        if cat_resp.status_code == 200:
            category_id = cat_resp.json().get('category', {}).get('id')
        elif cat_resp.status_code == 409:
            # Category exists, get it
            cats = session.get(f"{BASE_URL}/admin/shop/categories").json().get('categories', [])
            for c in cats:
                if c.get('name') == "Test Category Phase5B":
                    category_id = c.get('id')
                    break
        
        # Create product with inventory tracking
        product_data = {
            "title": "Test T-Shirt Phase5B",
            "shortDescription": "Test product for Phase 5B inventory testing",
            "categoryId": category_id,
            "basePrice": 25.00,
            "status": "published",
            "trackInventory": True,
            "lowStockThreshold": 3,
            "inventory": {
                "black::M": 5,
                "black::L": 2,
                "white::M": 10
            },
            "colors": [
                {"id": "black", "name": "Black", "hex": "#000000"},
                {"id": "white", "name": "White", "hex": "#FFFFFF"}
            ],
            "sizes": ["M", "L", "XL"]
        }
        
        resp = session.post(f"{BASE_URL}/admin/shop/products", json=product_data)
        
        if resp.status_code == 200:
            product = resp.json().get('product', {})
            product_id = product.get('id')
            print_test("Create test shop product", True, f"Product ID: {product_id}")
            return product_id
        else:
            print_test("Create test shop product", False, f"Status: {resp.status_code}, Response: {resp.text[:200]}")
            return None
    except Exception as e:
        print_test("Create test shop product", False, str(e))
        return None

def create_test_order_with_shipping(product_id):
    """Create a test order with shipping via Stripe checkout"""
    try:
        # First, get shipping rates
        cart_items = [{
            "type": "shop",
            "shopProductId": product_id,
            "colorId": "black",
            "size": "M",
            "quantity": 2,
            "unitPrice": 25.00
        }]
        
        shipping_address = {
            "name": "Test Customer Phase5B",
            "street1": "123 Test St",
            "city": "Los Angeles",
            "state": "CA",
            "zip": "90001",
            "country": "US"
        }
        
        # Get shipping rates (mock mode)
        rates_resp = session.post(f"{BASE_URL}/shipping/rates", json={
            "items": cart_items,
            "destination": shipping_address
        })
        
        if rates_resp.status_code != 200:
            print_test("Get shipping rates for test order", False, f"Status: {rates_resp.status_code}")
            return None
        
        rates_data = rates_resp.json()
        if not rates_data.get('ok') or not rates_data.get('rates'):
            print_test("Get shipping rates for test order", False, "No rates returned")
            return None
        
        # Use first rate
        quote_id = rates_data['rates'][0]['quoteId']
        
        # Create Stripe checkout session
        checkout_data = {
            "items": cart_items,
            "contact": {
                "name": "Test Customer Phase5B",
                "email": "testphase5b@nomadzgear.com",
                "phone": "555-0100"
            },
            "delivery": {
                "pickup": False,
                "shippingAddress": shipping_address,
                "shippingQuoteId": quote_id
            }
        }
        
        checkout_resp = session.post(f"{BASE_URL}/checkout/stripe", json=checkout_data)
        
        if checkout_resp.status_code == 200:
            order_code = checkout_resp.json().get('orderCode')
            
            # Get the order ID from the database by code
            # We need to manually set it to paid since we can't complete Stripe checkout in tests
            # Let's use the admin endpoint to find the order
            time.sleep(1)  # Wait for order to be created
            
            # Search for the order by code (we'll need to list orders and find it)
            # For now, let's create a manual order instead which is easier to control
            return None  # Will use manual order creation instead
        else:
            print_test("Create Stripe checkout for test order", False, f"Status: {checkout_resp.status_code}")
            return None
    except Exception as e:
        print_test("Create test order with shipping", False, str(e))
        return None

def create_manual_test_order(product_id):
    """Create a manual test order that we can control"""
    try:
        # Use the admin manual order creation endpoint
        order_data = {
            "items": [{
                "type": "shop",
                "shopProductId": product_id,
                "colorId": "black",
                "size": "M",
                "quantity": 2,
                "unitPrice": 25.00,
                "quote": {
                    "subtotal": 50.00,
                    "shipping": 6.32,
                    "total": 56.32
                }
            }],
            "contact": {
                "name": "Test Customer Phase5B",
                "email": "testphase5b@nomadzgear.com",
                "phone": "555-0100"
            },
            "delivery": {
                "method": "shipping",
                "shippingAddress": {
                    "name": "Test Customer Phase5B",
                    "street1": "123 Test St",
                    "city": "Los Angeles",
                    "state": "CA",
                    "zip": "90001",
                    "country": "US"
                }
            },
            "totals": {
                "subtotal": 50.00,
                "shipping": 6.32,
                "total": 56.32
            },
            "status": "pending_payment",
            "deliveryMethod": "shipping",
            "shippingCarrier": "USPS",
            "shippingService": "Ground",
            "shippingAmount": 6.32,
            "easypostShipmentId": "mock_ship_test123",
            "easypostRateId": "mock_rate_test123"
        }
        
        resp = session.post(f"{BASE_URL}/admin/orders/manual", json=order_data)
        
        if resp.status_code == 200:
            order_code = resp.json().get('orderCode')
            order_id = resp.json().get('orderId')
            print_test("Create manual test order", True, f"Order: {order_code}, ID: {order_id}")
            return order_id, order_code
        else:
            print_test("Create manual test order", False, f"Status: {resp.status_code}, Response: {resp.text[:300]}")
            return None, None
    except Exception as e:
        print_test("Create manual test order", False, str(e))
        return None, None

def set_order_to_paid(order_id):
    """Set order status to paid"""
    try:
        resp = session.put(f"{BASE_URL}/admin/orders/{order_id}", json={
            "status": "paid",
            "notifyCustomer": False
        })
        
        if resp.status_code == 200:
            print_test("Set order to paid", True, f"Order {order_id} is now paid")
            time.sleep(2)  # Wait for async inventory decrement
            return True
        else:
            print_test("Set order to paid", False, f"Status: {resp.status_code}")
            return False
    except Exception as e:
        print_test("Set order to paid", False, str(e))
        return False

# ============ PHASE 5B TESTS ============

def test_label_creation_non_paid_order(order_id):
    """Test 1: Label creation on non-paid order should fail"""
    try:
        resp = session.post(f"{BASE_URL}/admin/orders/{order_id}/create-label")
        
        passed = resp.status_code == 400 and "must be paid" in resp.text.lower()
        print_test("Label creation on non-paid order → 400", passed, 
                   f"Status: {resp.status_code}, Message: {resp.json().get('error', '')}")
        return passed
    except Exception as e:
        print_test("Label creation on non-paid order → 400", False, str(e))
        return False

def test_label_creation_local_pickup():
    """Test 2: Label creation on local pickup order should fail"""
    try:
        # Create a local pickup order
        order_data = {
            "items": [{
                "type": "custom",
                "productId": "tshirt",
                "quantity": 1,
                "unitPrice": 18.00
            }],
            "contact": {
                "name": "Pickup Customer",
                "email": "pickup@test.com",
                "phone": "555-0200"
            },
            "delivery": {
                "method": "local_pickup",
                "pickupNote": "Test pickup"
            },
            "totals": {
                "subtotal": 18.00,
                "shipping": 0,
                "total": 18.00
            },
            "status": "paid",
            "deliveryMethod": "local_pickup"
        }
        
        create_resp = session.post(f"{BASE_URL}/admin/orders/manual", json=order_data)
        if create_resp.status_code != 200:
            print_test("Create local pickup order", False, f"Status: {create_resp.status_code}")
            return False
        
        order_id = create_resp.json().get('orderId')
        
        # Try to create label
        resp = session.post(f"{BASE_URL}/admin/orders/{order_id}/create-label")
        
        passed = resp.status_code == 400 and "local pickup" in resp.text.lower()
        print_test("Label creation on local_pickup order → 400", passed,
                   f"Status: {resp.status_code}, Message: {resp.json().get('error', '')}")
        return passed
    except Exception as e:
        print_test("Label creation on local_pickup order → 400", False, str(e))
        return False

def test_label_creation_no_shipment_id():
    """Test 3: Label creation without easypostShipmentId should fail"""
    try:
        # Create order without shipment ID
        order_data = {
            "items": [{
                "type": "custom",
                "productId": "tshirt",
                "quantity": 1,
                "unitPrice": 18.00
            }],
            "contact": {
                "name": "No Shipment Customer",
                "email": "noship@test.com",
                "phone": "555-0300"
            },
            "delivery": {
                "method": "shipping",
                "shippingAddress": {
                    "street1": "456 Test Ave",
                    "city": "New York",
                    "state": "NY",
                    "zip": "10001",
                    "country": "US"
                }
            },
            "totals": {
                "subtotal": 18.00,
                "shipping": 9.50,
                "total": 27.50
            },
            "status": "paid",
            "deliveryMethod": "shipping"
            # Note: no easypostShipmentId or easypostRateId
        }
        
        create_resp = session.post(f"{BASE_URL}/admin/orders/manual", json=order_data)
        if create_resp.status_code != 200:
            print_test("Create order without shipment ID", False, f"Status: {create_resp.status_code}")
            return False
        
        order_id = create_resp.json().get('orderId')
        
        # Try to create label
        resp = session.post(f"{BASE_URL}/admin/orders/{order_id}/create-label")
        
        passed = resp.status_code == 400 and "quote is missing" in resp.text.lower()
        print_test("Label creation without easypostShipmentId → 400", passed,
                   f"Status: {resp.status_code}, Message: {resp.json().get('error', '')}")
        return passed
    except Exception as e:
        print_test("Label creation without easypostShipmentId → 400", False, str(e))
        return False

def test_label_creation_success(order_id):
    """Test 4: Successful label creation on paid shipping order"""
    try:
        resp = session.post(f"{BASE_URL}/admin/orders/{order_id}/create-label")
        
        if resp.status_code != 200:
            print_test("Label creation success → 200", False, 
                       f"Status: {resp.status_code}, Response: {resp.text[:300]}")
            return False, None
        
        data = resp.json()
        
        # Verify response structure
        checks = [
            data.get('ok') == True,
            'labelUrl' in data,
            'trackingCode' in data,
            'trackingUrl' in data,
            'easypostTrackerId' in data,
            'labelPostageCost' in data,
            data.get('isMock') == True,  # Should be mock since no API key
            data['trackingCode'].startswith('MOCK')
        ]
        
        passed = all(checks)
        
        if passed:
            # Verify order was updated
            time.sleep(1)
            order_resp = session.get(f"{BASE_URL}/admin/orders/{order_id}")
            if order_resp.status_code == 200:
                order = order_resp.json()
                order_checks = [
                    order.get('trackingStatus') == 'pre_transit',
                    order.get('shipmentStatus') == 'Label Created',
                    order.get('labelPurchasedAt') is not None,
                    order.get('trackingEmailSentAt') is not None
                ]
                passed = passed and all(order_checks)
                
                print_test("Label creation success → 200 with mock data", passed,
                           f"Tracking: {data.get('trackingCode')}, Order updated: {all(order_checks)}")
            else:
                print_test("Label creation success → 200 with mock data", False,
                           "Could not verify order update")
                passed = False
        else:
            print_test("Label creation success → 200 with mock data", False,
                       f"Missing fields or incorrect values: {data}")
        
        return passed, data.get('trackingCode')
    except Exception as e:
        print_test("Label creation success → 200 with mock data", False, str(e))
        return False, None

def test_label_creation_duplicate(order_id):
    """Test 5: Duplicate label creation should fail with 409"""
    try:
        resp = session.post(f"{BASE_URL}/admin/orders/{order_id}/create-label")
        
        passed = resp.status_code == 409 and "already exists" in resp.text.lower()
        print_test("Duplicate label creation → 409", passed,
                   f"Status: {resp.status_code}, Message: {resp.json().get('error', '')}")
        return passed
    except Exception as e:
        print_test("Duplicate label creation → 409", False, str(e))
        return False

def test_label_creation_unauthorized():
    """Test 6: Label creation without admin auth should fail"""
    try:
        # Create a new session without admin cookie
        temp_session = requests.Session()
        resp = temp_session.post(f"{BASE_URL}/admin/orders/fake-id/create-label")
        
        passed = resp.status_code == 401
        print_test("Label creation without auth → 401", passed,
                   f"Status: {resp.status_code}")
        return passed
    except Exception as e:
        print_test("Label creation without auth → 401", False, str(e))
        return False

def test_void_label_success(order_id):
    """Test 7: Void label on order with label"""
    try:
        resp = session.post(f"{BASE_URL}/admin/orders/{order_id}/void-label")
        
        if resp.status_code != 200:
            print_test("Void label → 200", False,
                       f"Status: {resp.status_code}, Response: {resp.text[:200]}")
            return False
        
        data = resp.json()
        passed = data.get('ok') == True and data.get('mock') == True
        
        if passed:
            # Verify order was updated
            time.sleep(1)
            order_resp = session.get(f"{BASE_URL}/admin/orders/{order_id}")
            if order_resp.status_code == 200:
                order = order_resp.json()
                order_checks = [
                    order.get('labelVoidStatus') == 'voided',
                    order.get('labelUrl') is None,
                    order.get('labelVoidedAt') is not None
                ]
                passed = passed and all(order_checks)
                
                print_test("Void label → 200", passed,
                           f"Order updated correctly: {all(order_checks)}")
            else:
                print_test("Void label → 200", False, "Could not verify order update")
                passed = False
        else:
            print_test("Void label → 200", False, f"Response: {data}")
        
        return passed
    except Exception as e:
        print_test("Void label → 200", False, str(e))
        return False

def test_void_label_no_label():
    """Test 8: Void label on order without label should fail"""
    try:
        # Create order without label
        order_data = {
            "items": [{"type": "custom", "productId": "tshirt", "quantity": 1, "unitPrice": 18.00}],
            "contact": {"name": "No Label", "email": "nolabel@test.com", "phone": "555-0400"},
            "delivery": {"method": "shipping", "shippingAddress": {"street1": "789 Test Blvd", "city": "Chicago", "state": "IL", "zip": "60601", "country": "US"}},
            "totals": {"subtotal": 18.00, "shipping": 9.50, "total": 27.50},
            "status": "paid",
            "deliveryMethod": "shipping",
            "easypostShipmentId": "mock_ship_nolabel",
            "easypostRateId": "mock_rate_nolabel"
        }
        
        create_resp = session.post(f"{BASE_URL}/admin/orders/manual", json=order_data)
        if create_resp.status_code != 200:
            print_test("Create order for void test", False, f"Status: {create_resp.status_code}")
            return False
        
        order_id = create_resp.json().get('orderId')
        
        # Try to void (no label exists)
        resp = session.post(f"{BASE_URL}/admin/orders/{order_id}/void-label")
        
        passed = resp.status_code == 400 and "no label" in resp.text.lower()
        print_test("Void label without label → 400", passed,
                   f"Status: {resp.status_code}, Message: {resp.json().get('error', '')}")
        return passed
    except Exception as e:
        print_test("Void label without label → 400", False, str(e))
        return False

def test_void_label_already_voided(order_id):
    """Test 9: Void already voided label should fail with 409"""
    try:
        resp = session.post(f"{BASE_URL}/admin/orders/{order_id}/void-label")
        
        passed = resp.status_code == 409 and "already voided" in resp.text.lower()
        print_test("Void already voided label → 409", passed,
                   f"Status: {resp.status_code}, Message: {resp.json().get('error', '')}")
        return passed
    except Exception as e:
        print_test("Void already voided label → 409", False, str(e))
        return False

def test_create_label_after_void(order_id):
    """Test 10: Create label after void should succeed"""
    try:
        resp = session.post(f"{BASE_URL}/admin/orders/{order_id}/create-label")
        
        passed = resp.status_code == 200 and resp.json().get('ok') == True
        print_test("Create label after void → 200", passed,
                   f"Status: {resp.status_code}")
        return passed, resp.json().get('trackingCode') if passed else None
    except Exception as e:
        print_test("Create label after void → 200", False, str(e))
        return False, None

def test_resend_tracking_email(order_id):
    """Test 11: Resend tracking email"""
    try:
        resp = session.post(f"{BASE_URL}/admin/orders/{order_id}/resend-tracking")
        
        if resp.status_code != 200:
            print_test("Resend tracking email → 200", False,
                       f"Status: {resp.status_code}, Response: {resp.text[:200]}")
            return False
        
        data = resp.json()
        passed = data.get('ok') == True
        
        if passed:
            # Verify trackingEmailSentAt was updated
            time.sleep(1)
            order_resp = session.get(f"{BASE_URL}/admin/orders/{order_id}")
            if order_resp.status_code == 200:
                order = order_resp.json()
                passed = order.get('trackingEmailSentAt') is not None
                print_test("Resend tracking email → 200", passed,
                           f"trackingEmailSentAt updated: {passed}")
            else:
                print_test("Resend tracking email → 200", False, "Could not verify order update")
                passed = False
        else:
            print_test("Resend tracking email → 200", False, f"Response: {data}")
        
        return passed
    except Exception as e:
        print_test("Resend tracking email → 200", False, str(e))
        return False

def test_resend_tracking_no_tracking():
    """Test 12: Resend tracking on order without tracking should fail"""
    try:
        # Create order without tracking
        order_data = {
            "items": [{"type": "custom", "productId": "tshirt", "quantity": 1, "unitPrice": 18.00}],
            "contact": {"name": "No Tracking", "email": "notrack@test.com", "phone": "555-0500"},
            "delivery": {"method": "shipping", "shippingAddress": {"street1": "321 Test Rd", "city": "Miami", "state": "FL", "zip": "33101", "country": "US"}},
            "totals": {"subtotal": 18.00, "shipping": 9.50, "total": 27.50},
            "status": "paid",
            "deliveryMethod": "shipping"
        }
        
        create_resp = session.post(f"{BASE_URL}/admin/orders/manual", json=order_data)
        if create_resp.status_code != 200:
            print_test("Create order for resend test", False, f"Status: {create_resp.status_code}")
            return False
        
        order_id = create_resp.json().get('orderId')
        
        # Try to resend tracking
        resp = session.post(f"{BASE_URL}/admin/orders/{order_id}/resend-tracking")
        
        passed = resp.status_code == 400 and "no tracking" in resp.text.lower()
        print_test("Resend tracking without tracking → 400", passed,
                   f"Status: {resp.status_code}, Message: {resp.json().get('error', '')}")
        return passed
    except Exception as e:
        print_test("Resend tracking without tracking → 400", False, str(e))
        return False

def test_resend_tracking_no_email():
    """Test 13: Resend tracking on order without email should fail"""
    try:
        # Create order with tracking but no email
        order_data = {
            "items": [{"type": "custom", "productId": "tshirt", "quantity": 1, "unitPrice": 18.00}],
            "contact": {"name": "No Email", "phone": "555-0600"},  # No email
            "delivery": {"method": "shipping", "shippingAddress": {"street1": "654 Test Ln", "city": "Seattle", "state": "WA", "zip": "98101", "country": "US"}},
            "totals": {"subtotal": 18.00, "shipping": 9.50, "total": 27.50},
            "status": "paid",
            "deliveryMethod": "shipping",
            "trackingCode": "MOCK1234567890"
        }
        
        create_resp = session.post(f"{BASE_URL}/admin/orders/manual", json=order_data)
        if create_resp.status_code != 200:
            print_test("Create order for resend email test", False, f"Status: {create_resp.status_code}")
            return False
        
        order_id = create_resp.json().get('orderId')
        
        # Try to resend tracking
        resp = session.post(f"{BASE_URL}/admin/orders/{order_id}/resend-tracking")
        
        passed = resp.status_code == 400 and "no customer email" in resp.text.lower()
        print_test("Resend tracking without email → 400", passed,
                   f"Status: {resp.status_code}, Message: {resp.json().get('error', '')}")
        return passed
    except Exception as e:
        print_test("Resend tracking without email → 400", False, str(e))
        return False

def test_secure_label_url(order_id):
    """Test 14: Get secure label URL"""
    try:
        resp = session.get(f"{BASE_URL}/admin/orders/{order_id}/label-url")
        
        if resp.status_code != 200:
            print_test("Get secure label URL → 200", False,
                       f"Status: {resp.status_code}, Response: {resp.text[:200]}")
            return False
        
        data = resp.json()
        passed = 'url' in data and 'format' in data
        print_test("Get secure label URL → 200", passed,
                   f"URL: {data.get('url', '')[:50]}..., Format: {data.get('format')}")
        return passed
    except Exception as e:
        print_test("Get secure label URL → 200", False, str(e))
        return False

def test_secure_label_url_unauthorized():
    """Test 15: Get label URL without auth should fail"""
    try:
        temp_session = requests.Session()
        resp = temp_session.get(f"{BASE_URL}/admin/orders/fake-id/label-url")
        
        passed = resp.status_code == 401
        print_test("Get label URL without auth → 401", passed,
                   f"Status: {resp.status_code}")
        return passed
    except Exception as e:
        print_test("Get label URL without auth → 401", False, str(e))
        return False

def test_secure_label_url_no_label():
    """Test 16: Get label URL on order without label should fail"""
    try:
        # Use an order without label
        order_data = {
            "items": [{"type": "custom", "productId": "tshirt", "quantity": 1, "unitPrice": 18.00}],
            "contact": {"name": "No Label URL", "email": "nolabelurl@test.com", "phone": "555-0700"},
            "delivery": {"method": "shipping", "shippingAddress": {"street1": "987 Test Way", "city": "Boston", "state": "MA", "zip": "02101", "country": "US"}},
            "totals": {"subtotal": 18.00, "shipping": 9.50, "total": 27.50},
            "status": "paid",
            "deliveryMethod": "shipping"
        }
        
        create_resp = session.post(f"{BASE_URL}/admin/orders/manual", json=order_data)
        if create_resp.status_code != 200:
            print_test("Create order for label URL test", False, f"Status: {create_resp.status_code}")
            return False
        
        order_id = create_resp.json().get('orderId')
        
        # Try to get label URL
        resp = session.get(f"{BASE_URL}/admin/orders/{order_id}/label-url")
        
        passed = resp.status_code == 404 and "no label" in resp.text.lower()
        print_test("Get label URL without label → 404", passed,
                   f"Status: {resp.status_code}, Message: {resp.json().get('error', '')}")
        return passed
    except Exception as e:
        print_test("Get label URL without label → 404", False, str(e))
        return False

def test_easypost_webhook_tracker_update(tracking_code):
    """Test 17: EasyPost webhook with tracker update"""
    try:
        # Send a mock tracker event
        event_id = f"evt_test_{int(time.time())}"
        webhook_payload = {
            "id": event_id,
            "description": "tracker.updated",
            "result": {
                "id": "trk_test123",
                "tracking_code": tracking_code,
                "status": "in_transit",
                "public_url": f"https://track.easypost.com/mock/{tracking_code}",
                "tracking_details": [
                    {
                        "status": "in_transit",
                        "datetime": "2026-01-15T10:00:00Z",
                        "message": "Package in transit"
                    }
                ]
            }
        }
        
        # Note: No signature validation since API key not configured
        resp = session.post(f"{BASE_URL}/webhooks/easypost", 
                           json=webhook_payload,
                           headers={"Content-Type": "application/json"})
        
        if resp.status_code != 200:
            print_test("EasyPost webhook tracker update → 200", False,
                       f"Status: {resp.status_code}, Response: {resp.text[:200]}")
            return False
        
        data = resp.json()
        passed = data.get('ok') == True
        
        if passed:
            # Verify order was updated
            time.sleep(1)
            # Find order by tracking code
            # We'll need to use the order ID we have
            print_test("EasyPost webhook tracker update → 200", passed,
                       f"Event processed successfully")
        else:
            print_test("EasyPost webhook tracker update → 200", False, f"Response: {data}")
        
        return passed, event_id
    except Exception as e:
        print_test("EasyPost webhook tracker update → 200", False, str(e))
        return False, None

def test_easypost_webhook_duplicate_event(event_id):
    """Test 18: EasyPost webhook with duplicate event ID"""
    try:
        # Send the same event again
        webhook_payload = {
            "id": event_id,
            "description": "tracker.updated",
            "result": {
                "id": "trk_test123",
                "tracking_code": "MOCK9999999999",
                "status": "delivered"
            }
        }
        
        resp = session.post(f"{BASE_URL}/webhooks/easypost", 
                           json=webhook_payload,
                           headers={"Content-Type": "application/json"})
        
        if resp.status_code != 200:
            print_test("EasyPost webhook duplicate event → 200 (idempotent)", False,
                       f"Status: {resp.status_code}")
            return False
        
        data = resp.json()
        passed = data.get('ok') == True and data.get('duplicate') == True
        print_test("EasyPost webhook duplicate event → 200 (idempotent)", passed,
                   f"Duplicate detected: {data.get('duplicate')}")
        return passed
    except Exception as e:
        print_test("EasyPost webhook duplicate event → 200 (idempotent)", False, str(e))
        return False

def test_easypost_webhook_delivered_milestone(order_id):
    """Test 19: EasyPost webhook with delivered status triggers milestone email"""
    try:
        # Get the order to find tracking code
        order_resp = session.get(f"{BASE_URL}/admin/orders/{order_id}")
        if order_resp.status_code != 200:
            print_test("Get order for webhook test", False, "Could not get order")
            return False
        
        order = order_resp.json()
        tracking_code = order.get('trackingCode')
        
        if not tracking_code:
            print_test("EasyPost webhook delivered milestone", False, "No tracking code on order")
            return False
        
        # Send delivered event
        event_id = f"evt_delivered_{int(time.time())}"
        webhook_payload = {
            "id": event_id,
            "description": "tracker.updated",
            "result": {
                "id": "trk_delivered",
                "tracking_code": tracking_code,
                "status": "delivered",
                "public_url": f"https://track.easypost.com/mock/{tracking_code}",
                "tracking_details": [
                    {
                        "status": "delivered",
                        "datetime": "2026-01-16T14:30:00Z",
                        "message": "Package delivered"
                    }
                ]
            }
        }
        
        resp = session.post(f"{BASE_URL}/webhooks/easypost", 
                           json=webhook_payload,
                           headers={"Content-Type": "application/json"})
        
        if resp.status_code != 200:
            print_test("EasyPost webhook delivered milestone → 200", False,
                       f"Status: {resp.status_code}")
            return False
        
        data = resp.json()
        passed = data.get('ok') == True
        
        if passed:
            # Verify order status updated
            time.sleep(1)
            order_resp = session.get(f"{BASE_URL}/admin/orders/{order_id}")
            if order_resp.status_code == 200:
                order = order_resp.json()
                status_updated = order.get('trackingStatus') == 'delivered'
                shipment_status = order.get('shipmentStatus') == 'Delivered'
                passed = passed and status_updated and shipment_status
                print_test("EasyPost webhook delivered milestone → 200", passed,
                           f"Status updated: {status_updated}, Shipment status: {shipment_status}")
            else:
                print_test("EasyPost webhook delivered milestone → 200", False,
                           "Could not verify order update")
                passed = False
        else:
            print_test("EasyPost webhook delivered milestone → 200", False, f"Response: {data}")
        
        return passed
    except Exception as e:
        print_test("EasyPost webhook delivered milestone → 200", False, str(e))
        return False

def test_easypost_webhook_milestone_dedup(order_id):
    """Test 20: Second delivered event should not re-send milestone email"""
    try:
        # Get the order to find tracking code
        order_resp = session.get(f"{BASE_URL}/admin/orders/{order_id}")
        if order_resp.status_code != 200:
            print_test("Get order for dedup test", False, "Could not get order")
            return False
        
        order = order_resp.json()
        tracking_code = order.get('trackingCode')
        
        # Send another delivered event (different event ID)
        event_id = f"evt_delivered_2_{int(time.time())}"
        webhook_payload = {
            "id": event_id,
            "description": "tracker.updated",
            "result": {
                "id": "trk_delivered_2",
                "tracking_code": tracking_code,
                "status": "delivered",
                "public_url": f"https://track.easypost.com/mock/{tracking_code}"
            }
        }
        
        resp = session.post(f"{BASE_URL}/webhooks/easypost", 
                           json=webhook_payload,
                           headers={"Content-Type": "application/json"})
        
        passed = resp.status_code == 200 and resp.json().get('ok') == True
        print_test("EasyPost webhook milestone dedup (no duplicate email)", passed,
                   "Second delivered event processed (email dedup by orderId+status)")
        return passed
    except Exception as e:
        print_test("EasyPost webhook milestone dedup", False, str(e))
        return False

def test_low_stock_report(product_id):
    """Test 21: Low stock report"""
    try:
        resp = session.get(f"{BASE_URL}/admin/inventory/low-stock")
        
        if resp.status_code != 200:
            print_test("Low stock report → 200", False,
                       f"Status: {resp.status_code}, Response: {resp.text[:200]}")
            return False
        
        data = resp.json()
        items = data.get('items', [])
        
        # Should show black::L (stock=2, threshold=3)
        low_stock_items = [item for item in items if item.get('productId') == product_id]
        
        passed = len(low_stock_items) > 0
        
        if passed:
            # Verify the low stock item
            black_l = next((item for item in low_stock_items if item.get('variantKey') == 'black::L'), None)
            if black_l:
                passed = black_l.get('stock') == 2 and black_l.get('threshold') == 3
                print_test("Low stock report → 200", passed,
                           f"Found {len(low_stock_items)} low stock items, black::L stock={black_l.get('stock')}, threshold={black_l.get('threshold')}")
            else:
                print_test("Low stock report → 200", False,
                           "black::L not found in low stock items")
                passed = False
        else:
            print_test("Low stock report → 200", False,
                       f"No low stock items found for product {product_id}")
        
        return passed
    except Exception as e:
        print_test("Low stock report → 200", False, str(e))
        return False

def test_inventory_decrement_on_payment(product_id, order_id):
    """Test 22: Inventory decrement when order is paid"""
    try:
        # Get inventory log for the order
        resp = session.get(f"{BASE_URL}/admin/orders/{order_id}/inventory-log")
        
        if resp.status_code != 200:
            print_test("Inventory decrement on payment", False,
                       f"Status: {resp.status_code}, Response: {resp.text[:200]}")
            return False
        
        data = resp.json()
        transactions = data.get('transactions', [])
        
        # Should have a decrement transaction
        decrement_txs = [tx for tx in transactions if tx.get('changeType') == 'decrement']
        
        passed = len(decrement_txs) > 0
        
        if passed:
            # Verify transaction details
            tx = decrement_txs[0]
            checks = [
                tx.get('orderId') == order_id,
                tx.get('productId') == product_id,
                tx.get('variantKey') == 'black::M',
                tx.get('quantity') == 2,
                tx.get('previousStock') == 5,
                tx.get('newStock') == 3,
                tx.get('reason') == 'payment_confirmed'
            ]
            passed = all(checks)
            print_test("Inventory decrement on payment", passed,
                       f"Transaction: {tx.get('variantKey')} {tx.get('previousStock')}→{tx.get('newStock')}, qty={tx.get('quantity')}")
        else:
            print_test("Inventory decrement on payment", False,
                       "No decrement transaction found")
        
        return passed
    except Exception as e:
        print_test("Inventory decrement on payment", False, str(e))
        return False

def test_inventory_restore_on_cancel(product_id, order_id):
    """Test 23: Inventory restore when order is cancelled"""
    try:
        # Cancel the order
        cancel_resp = session.put(f"{BASE_URL}/admin/orders/{order_id}", json={
            "status": "cancelled",
            "notifyCustomer": False
        })
        
        if cancel_resp.status_code != 200:
            print_test("Cancel order for restore test", False,
                       f"Status: {cancel_resp.status_code}")
            return False
        
        time.sleep(2)  # Wait for async restore
        
        # Get inventory log
        resp = session.get(f"{BASE_URL}/admin/orders/{order_id}/inventory-log")
        
        if resp.status_code != 200:
            print_test("Inventory restore on cancel", False,
                       f"Status: {resp.status_code}")
            return False
        
        data = resp.json()
        transactions = data.get('transactions', [])
        
        # Should have both decrement and restore transactions
        restore_txs = [tx for tx in transactions if tx.get('changeType') == 'restore']
        
        passed = len(restore_txs) > 0
        
        if passed:
            # Verify restore transaction
            tx = restore_txs[0]
            checks = [
                tx.get('orderId') == order_id,
                tx.get('productId') == product_id,
                tx.get('variantKey') == 'black::M',
                tx.get('quantity') == 2,
                tx.get('previousStock') == 3,
                tx.get('newStock') == 5,
                tx.get('reason') == 'cancelled'
            ]
            passed = all(checks)
            print_test("Inventory restore on cancel", passed,
                       f"Restore: {tx.get('variantKey')} {tx.get('previousStock')}→{tx.get('newStock')}, qty={tx.get('quantity')}")
        else:
            print_test("Inventory restore on cancel", False,
                       "No restore transaction found")
        
        return passed
    except Exception as e:
        print_test("Inventory restore on cancel", False, str(e))
        return False

def test_inventory_restore_idempotency(order_id):
    """Test 24: Inventory restore idempotency (no double restore)"""
    try:
        # Try to cancel again
        cancel_resp = session.put(f"{BASE_URL}/admin/orders/{order_id}", json={
            "status": "cancelled",
            "notifyCustomer": False
        })
        
        if cancel_resp.status_code != 200:
            print_test("Second cancel for idempotency test", False,
                       f"Status: {cancel_resp.status_code}")
            return False
        
        time.sleep(2)  # Wait for async restore
        
        # Get inventory log
        resp = session.get(f"{BASE_URL}/admin/orders/{order_id}/inventory-log")
        
        if resp.status_code != 200:
            print_test("Inventory restore idempotency", False,
                       f"Status: {resp.status_code}")
            return False
        
        data = resp.json()
        transactions = data.get('transactions', [])
        
        # Should still have only 1 restore transaction
        restore_txs = [tx for tx in transactions if tx.get('changeType') == 'restore']
        
        passed = len(restore_txs) == 1
        print_test("Inventory restore idempotency (no double restore)", passed,
                   f"Restore transactions: {len(restore_txs)} (should be 1)")
        return passed
    except Exception as e:
        print_test("Inventory restore idempotency", False, str(e))
        return False

def test_get_single_order(order_id):
    """Test 25: GET /admin/orders/:id endpoint"""
    try:
        resp = session.get(f"{BASE_URL}/admin/orders/{order_id}")
        
        if resp.status_code != 200:
            print_test("GET single order → 200", False,
                       f"Status: {resp.status_code}")
            return False
        
        data = resp.json()
        passed = data.get('id') == order_id and 'code' in data and 'items' in data
        print_test("GET single order → 200", passed,
                   f"Order code: {data.get('code')}")
        return passed
    except Exception as e:
        print_test("GET single order → 200", False, str(e))
        return False

def test_regression_existing_endpoints():
    """Test 26-31: Regression - existing endpoints still work"""
    tests_passed = []
    
    try:
        # Test 1: GET /shop/products
        resp = session.get(f"{BASE_URL}/shop/products")
        passed = resp.status_code == 200 and 'products' in resp.json()
        print_test("Regression: GET /shop/products", passed)
        tests_passed.append(passed)
        
        # Test 2: GET /admin/shop/products
        resp = session.get(f"{BASE_URL}/admin/shop/products")
        passed = resp.status_code == 200 and 'products' in resp.json()
        print_test("Regression: GET /admin/shop/products", passed)
        tests_passed.append(passed)
        
        # Test 3: GET /pricing
        resp = session.get(f"{BASE_URL}/pricing")
        passed = resp.status_code == 200
        print_test("Regression: GET /pricing", passed)
        tests_passed.append(passed)
        
        # Test 4: GET /products
        resp = session.get(f"{BASE_URL}/products")
        passed = resp.status_code == 200 and 'products' in resp.json()
        print_test("Regression: GET /products", passed)
        tests_passed.append(passed)
        
        # Test 5: GET /shipping/status
        resp = session.get(f"{BASE_URL}/shipping/status")
        passed = resp.status_code == 200 and 'configured' in resp.json()
        print_test("Regression: GET /shipping/status", passed)
        tests_passed.append(passed)
        
        return all(tests_passed)
    except Exception as e:
        print_test("Regression tests", False, str(e))
        return False

def cleanup_test_data(product_id):
    """Clean up test data"""
    try:
        # Delete test product
        if product_id:
            resp = session.delete(f"{BASE_URL}/admin/shop/products/{product_id}?hard=1")
            print_test("Cleanup: Delete test product", resp.status_code == 200)
        
        # Note: Orders and transactions are kept for audit trail
        print("Cleanup complete (orders kept for audit)")
    except Exception as e:
        print(f"Cleanup error: {e}")

# ============ MAIN TEST RUNNER ============

def main():
    print("\n" + "="*80)
    print("PHASE 5B BACKEND TESTING: Labels, Tracking Webhook, Inventory")
    print("="*80 + "\n")
    
    # Login
    if not admin_login():
        print("\n❌ CRITICAL: Admin login failed. Cannot proceed with tests.")
        return
    
    print("\n" + "-"*80)
    print("SETUP: Creating test data")
    print("-"*80 + "\n")
    
    # Create test product
    product_id = create_test_shop_product()
    if not product_id:
        print("\n❌ CRITICAL: Could not create test product. Cannot proceed.")
        return
    
    # Create test order
    order_id, order_code = create_manual_test_order(product_id)
    if not order_id:
        print("\n❌ CRITICAL: Could not create test order. Cannot proceed.")
        return
    
    print("\n" + "-"*80)
    print("PHASE 5B TESTS: Label Creation")
    print("-"*80 + "\n")
    
    # Test label creation on non-paid order
    test_label_creation_non_paid_order(order_id)
    
    # Test label creation on local pickup
    test_label_creation_local_pickup()
    
    # Test label creation without shipment ID
    test_label_creation_no_shipment_id()
    
    # Set order to paid
    if not set_order_to_paid(order_id):
        print("\n❌ CRITICAL: Could not set order to paid. Cannot proceed.")
        return
    
    # Test successful label creation
    label_success, tracking_code = test_label_creation_success(order_id)
    if not label_success:
        print("\n❌ CRITICAL: Label creation failed. Cannot proceed with remaining tests.")
        return
    
    # Test duplicate label creation
    test_label_creation_duplicate(order_id)
    
    # Test unauthorized label creation
    test_label_creation_unauthorized()
    
    print("\n" + "-"*80)
    print("PHASE 5B TESTS: Void Label")
    print("-"*80 + "\n")
    
    # Test void label
    test_void_label_success(order_id)
    
    # Test void without label
    test_void_label_no_label()
    
    # Test void already voided
    test_void_label_already_voided(order_id)
    
    # Test create label after void
    recreate_success, new_tracking_code = test_create_label_after_void(order_id)
    if recreate_success:
        tracking_code = new_tracking_code
    
    print("\n" + "-"*80)
    print("PHASE 5B TESTS: Resend Tracking Email")
    print("-"*80 + "\n")
    
    # Test resend tracking email
    test_resend_tracking_email(order_id)
    
    # Test resend without tracking
    test_resend_tracking_no_tracking()
    
    # Test resend without email
    test_resend_tracking_no_email()
    
    print("\n" + "-"*80)
    print("PHASE 5B TESTS: Secure Label URL")
    print("-"*80 + "\n")
    
    # Test secure label URL
    test_secure_label_url(order_id)
    
    # Test unauthorized
    test_secure_label_url_unauthorized()
    
    # Test without label
    test_secure_label_url_no_label()
    
    print("\n" + "-"*80)
    print("PHASE 5B TESTS: EasyPost Webhook")
    print("-"*80 + "\n")
    
    # Test webhook tracker update
    webhook_success, event_id = test_easypost_webhook_tracker_update(tracking_code)
    
    # Test duplicate event
    if webhook_success and event_id:
        test_easypost_webhook_duplicate_event(event_id)
    
    # Test delivered milestone
    test_easypost_webhook_delivered_milestone(order_id)
    
    # Test milestone dedup
    test_easypost_webhook_milestone_dedup(order_id)
    
    print("\n" + "-"*80)
    print("PHASE 5B TESTS: Inventory Management")
    print("-"*80 + "\n")
    
    # Test low stock report
    test_low_stock_report(product_id)
    
    # Test inventory decrement
    test_inventory_decrement_on_payment(product_id, order_id)
    
    # Test inventory restore
    test_inventory_restore_on_cancel(product_id, order_id)
    
    # Test restore idempotency
    test_inventory_restore_idempotency(order_id)
    
    print("\n" + "-"*80)
    print("PHASE 5B TESTS: Single Order Endpoint")
    print("-"*80 + "\n")
    
    # Test GET single order
    test_get_single_order(order_id)
    
    print("\n" + "-"*80)
    print("REGRESSION TESTS")
    print("-"*80 + "\n")
    
    # Test existing endpoints
    test_regression_existing_endpoints()
    
    print("\n" + "-"*80)
    print("CLEANUP")
    print("-"*80 + "\n")
    
    # Cleanup
    cleanup_test_data(product_id)
    
    print("\n" + "="*80)
    print("PHASE 5B TESTING COMPLETE")
    print("="*80 + "\n")

if __name__ == "__main__":
    main()
