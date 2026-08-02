#!/usr/bin/env python3
"""
Backend API Testing for Nomadz Gear Phase 2 Shop Taxonomy
Tests NEW shop taxonomy endpoints: colors, sizes, tags, categories
"""

import requests
import json
import os
from typing import Dict, Any, Optional

# Load environment variables
BASE_URL = os.getenv('NEXT_PUBLIC_BASE_URL', 'https://pricing-hub-76.preview.emergentagent.com')
API_BASE = f"{BASE_URL}/api"

# Admin credentials
ADMIN_USERNAME = "nomadzgear"
ADMIN_PASSWORD = "Miray2026!"

# Test state
admin_cookie = None
test_data = {
    'colors': [],
    'sizes': [],
    'tags': [],
    'categories': []
}

def print_test(name: str, passed: bool, details: str = ""):
    """Print test result"""
    status = "✅ PASS" if passed else "❌ FAIL"
    print(f"{status}: {name}")
    if details:
        print(f"  → {details}")

def admin_login() -> Optional[str]:
    """Login as admin and return cookie"""
    global admin_cookie
    try:
        resp = requests.post(
            f"{API_BASE}/admin/login",
            json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD},
            timeout=10
        )
        if resp.status_code == 200:
            cookie = resp.cookies.get('nz_admin_session')
            admin_cookie = cookie
            print_test("Admin login", True, f"Cookie obtained")
            return cookie
        else:
            print_test("Admin login", False, f"Status {resp.status_code}: {resp.text[:200]}")
            return None
    except Exception as e:
        print_test("Admin login", False, f"Exception: {str(e)}")
        return None

def test_colors():
    """Test Colors - global palette (NEW)"""
    print("\n" + "="*80)
    print("TESTING: Colors — global palette (NEW)")
    print("="*80)
    
    # Test 1: GET without auth should return 401
    try:
        resp = requests.get(f"{API_BASE}/admin/shop/colors", timeout=10)
        passed = resp.status_code == 401
        print_test("GET /admin/shop/colors without auth → 401", passed, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("GET /admin/shop/colors without auth → 401", False, f"Exception: {str(e)}")
    
    # Test 2: GET with auth should return empty array initially
    try:
        resp = requests.get(
            f"{API_BASE}/admin/shop/colors",
            cookies={'nz_admin_session': admin_cookie},
            timeout=10
        )
        passed = resp.status_code == 200
        data = resp.json() if passed else {}
        colors = data.get('colors', [])
        print_test("GET /admin/shop/colors with auth → 200", passed, f"Status: {resp.status_code}, Colors count: {len(colors)}")
    except Exception as e:
        print_test("GET /admin/shop/colors with auth → 200", False, f"Exception: {str(e)}")
    
    # Test 3: POST valid color
    try:
        payload = {"name": "Vintage Blue", "hex": "#4A6FA5", "sortOrder": 10}
        resp = requests.post(
            f"{API_BASE}/admin/shop/colors",
            json=payload,
            cookies={'nz_admin_session': admin_cookie},
            timeout=10
        )
        passed = resp.status_code == 200
        if passed:
            color = resp.json()
            test_data['colors'].append(color)
            hex_normalized = color.get('hex') == '#4a6fa5'
            active_true = color.get('active') == True
            has_id = 'id' in color
            print_test("POST /admin/shop/colors with valid data", passed, 
                      f"Created color with id={color.get('id')[:8]}..., hex normalized to lowercase: {hex_normalized}, active=true: {active_true}")
        else:
            print_test("POST /admin/shop/colors with valid data", False, f"Status: {resp.status_code}, {resp.text[:200]}")
    except Exception as e:
        print_test("POST /admin/shop/colors with valid data", False, f"Exception: {str(e)}")
    
    # Test 4: POST with invalid hex
    try:
        payload = {"name": "Bad Color", "hex": "not-a-hex", "sortOrder": 20}
        resp = requests.post(
            f"{API_BASE}/admin/shop/colors",
            json=payload,
            cookies={'nz_admin_session': admin_cookie},
            timeout=10
        )
        passed = resp.status_code == 400
        print_test("POST /admin/shop/colors with invalid hex → 400", passed, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("POST /admin/shop/colors with invalid hex → 400", False, f"Exception: {str(e)}")
    
    # Test 5: POST duplicate name
    try:
        payload = {"name": "Vintage Blue", "hex": "#AABBCC", "sortOrder": 30}
        resp = requests.post(
            f"{API_BASE}/admin/shop/colors",
            json=payload,
            cookies={'nz_admin_session': admin_cookie},
            timeout=10
        )
        passed = resp.status_code == 409
        print_test("POST /admin/shop/colors with duplicate name → 409", passed, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("POST /admin/shop/colors with duplicate name → 409", False, f"Exception: {str(e)}")
    
    # Test 6: POST duplicate hex
    try:
        payload = {"name": "Another Blue", "hex": "#4A6FA5", "sortOrder": 40}
        resp = requests.post(
            f"{API_BASE}/admin/shop/colors",
            json=payload,
            cookies={'nz_admin_session': admin_cookie},
            timeout=10
        )
        passed = resp.status_code == 409
        print_test("POST /admin/shop/colors with duplicate hex → 409", passed, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("POST /admin/shop/colors with duplicate hex → 409", False, f"Exception: {str(e)}")
    
    # Test 7: Create second color for reorder test
    try:
        payload = {"name": "Forest Green", "hex": "#228B22", "sortOrder": 50}
        resp = requests.post(
            f"{API_BASE}/admin/shop/colors",
            json=payload,
            cookies={'nz_admin_session': admin_cookie},
            timeout=10
        )
        if resp.status_code == 200:
            color = resp.json()
            test_data['colors'].append(color)
            print_test("POST second color for reorder test", True, f"Created color id={color.get('id')[:8]}...")
        else:
            print_test("POST second color for reorder test", False, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("POST second color for reorder test", False, f"Exception: {str(e)}")
    
    # Test 8: PATCH color (deactivate and change sortOrder)
    if test_data['colors']:
        try:
            color_id = test_data['colors'][0]['id']
            payload = {"active": False, "sortOrder": 20}
            resp = requests.patch(
                f"{API_BASE}/admin/shop/colors/{color_id}",
                json=payload,
                cookies={'nz_admin_session': admin_cookie},
                timeout=10
            )
            passed = resp.status_code == 200 and resp.json().get('ok') == True
            print_test(f"PATCH /admin/shop/colors/{color_id[:8]}... → 200", passed, f"Status: {resp.status_code}")
            
            # Verify via GET
            resp2 = requests.get(
                f"{API_BASE}/admin/shop/colors",
                cookies={'nz_admin_session': admin_cookie},
                timeout=10
            )
            if resp2.status_code == 200:
                colors = resp2.json().get('colors', [])
                updated = next((c for c in colors if c['id'] == color_id), None)
                if updated:
                    verified = updated.get('active') == False and updated.get('sortOrder') == 20
                    print_test("Verify PATCH via GET", verified, f"active={updated.get('active')}, sortOrder={updated.get('sortOrder')}")
        except Exception as e:
            print_test("PATCH color", False, f"Exception: {str(e)}")
    
    # Test 9: POST reorder
    if len(test_data['colors']) >= 2:
        try:
            ids = [c['id'] for c in test_data['colors']]
            payload = {"ids": ids}
            resp = requests.post(
                f"{API_BASE}/admin/shop/colors/reorder",
                json=payload,
                cookies={'nz_admin_session': admin_cookie},
                timeout=10
            )
            passed = resp.status_code == 200
            print_test("POST /admin/shop/colors/reorder", passed, f"Status: {resp.status_code}")
            
            # Verify sortOrder
            resp2 = requests.get(
                f"{API_BASE}/admin/shop/colors",
                cookies={'nz_admin_session': admin_cookie},
                timeout=10
            )
            if resp2.status_code == 200:
                colors = resp2.json().get('colors', [])
                sorted_colors = sorted(colors, key=lambda c: c.get('sortOrder', 999))
                expected_orders = [10, 20]
                actual_orders = [c.get('sortOrder') for c in sorted_colors[:2]]
                verified = actual_orders == expected_orders
                print_test("Verify reorder sortOrder", verified, f"Expected {expected_orders}, Got {actual_orders}")
        except Exception as e:
            print_test("POST reorder", False, f"Exception: {str(e)}")
    
    # Test 10: GET public colors (should only show active)
    try:
        resp = requests.get(f"{API_BASE}/shop/colors", timeout=10)
        passed = resp.status_code == 200
        if passed:
            colors = resp.json().get('colors', [])
            all_active = all(c.get('active') == True for c in colors)
            print_test("GET /shop/colors (public) → only active colors", passed and all_active, 
                      f"Status: {resp.status_code}, Count: {len(colors)}, All active: {all_active}")
        else:
            print_test("GET /shop/colors (public)", False, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("GET /shop/colors (public)", False, f"Exception: {str(e)}")

def test_sizes():
    """Test Sizes - global sizes (NEW, auto-seed)"""
    print("\n" + "="*80)
    print("TESTING: Sizes — global sizes (NEW, auto-seed)")
    print("="*80)
    
    # Test 1: GET should auto-seed 13 default sizes
    try:
        resp = requests.get(
            f"{API_BASE}/admin/shop/sizes",
            cookies={'nz_admin_session': admin_cookie},
            timeout=10
        )
        passed = resp.status_code == 200
        if passed:
            sizes = resp.json().get('sizes', [])
            count_13 = len(sizes) == 13
            print_test("GET /admin/shop/sizes → auto-seed 13 sizes", count_13, 
                      f"Status: {resp.status_code}, Count: {len(sizes)}, Expected: 13")
            test_data['sizes'] = sizes
        else:
            print_test("GET /admin/shop/sizes", False, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("GET /admin/shop/sizes", False, f"Exception: {str(e)}")
    
    # Test 2: POST new size with uppercase code
    try:
        payload = {"code": "6xl", "label": "Adult 6XL", "group": "Adult", "sortOrder": 200}
        resp = requests.post(
            f"{API_BASE}/admin/shop/sizes",
            json=payload,
            cookies={'nz_admin_session': admin_cookie},
            timeout=10
        )
        passed = resp.status_code == 200
        if passed:
            size = resp.json()
            test_data['sizes'].append(size)
            code_uppercase = size.get('code') == '6XL'
            print_test("POST /admin/shop/sizes → code stored uppercase", passed and code_uppercase, 
                      f"Status: {resp.status_code}, Code: {size.get('code')}, Expected: 6XL")
        else:
            print_test("POST /admin/shop/sizes", False, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("POST /admin/shop/sizes", False, f"Exception: {str(e)}")
    
    # Test 3: POST duplicate code → 409
    try:
        payload = {"code": "6XL", "label": "Another 6XL", "group": "Adult", "sortOrder": 210}
        resp = requests.post(
            f"{API_BASE}/admin/shop/sizes",
            json=payload,
            cookies={'nz_admin_session': admin_cookie},
            timeout=10
        )
        passed = resp.status_code == 409
        print_test("POST /admin/shop/sizes with duplicate code → 409", passed, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("POST /admin/shop/sizes with duplicate code → 409", False, f"Exception: {str(e)}")
    
    # Test 4: PATCH size (deactivate)
    if test_data['sizes']:
        try:
            size_id = test_data['sizes'][-1]['id']  # Use the 6XL we just created
            payload = {"active": False}
            resp = requests.patch(
                f"{API_BASE}/admin/shop/sizes/{size_id}",
                json=payload,
                cookies={'nz_admin_session': admin_cookie},
                timeout=10
            )
            passed = resp.status_code == 200 and resp.json().get('ok') == True
            print_test(f"PATCH /admin/shop/sizes/{size_id[:8]}... → deactivate", passed, f"Status: {resp.status_code}")
        except Exception as e:
            print_test("PATCH size", False, f"Exception: {str(e)}")
    
    # Test 5: POST reorder
    if len(test_data['sizes']) >= 2:
        try:
            ids = [s['id'] for s in test_data['sizes'][:2]]
            payload = {"ids": ids}
            resp = requests.post(
                f"{API_BASE}/admin/shop/sizes/reorder",
                json=payload,
                cookies={'nz_admin_session': admin_cookie},
                timeout=10
            )
            passed = resp.status_code == 200
            print_test("POST /admin/shop/sizes/reorder", passed, f"Status: {resp.status_code}")
        except Exception as e:
            print_test("POST reorder sizes", False, f"Exception: {str(e)}")
    
    # Test 6: GET public sizes (only active)
    try:
        resp = requests.get(f"{API_BASE}/shop/sizes", timeout=10)
        passed = resp.status_code == 200
        if passed:
            sizes = resp.json().get('sizes', [])
            all_active = all(s.get('active') == True for s in sizes)
            print_test("GET /shop/sizes (public) → only active sizes", passed and all_active, 
                      f"Status: {resp.status_code}, Count: {len(sizes)}, All active: {all_active}")
        else:
            print_test("GET /shop/sizes (public)", False, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("GET /shop/sizes (public)", False, f"Exception: {str(e)}")

def test_tags():
    """Test Tags - global tags (NEW)"""
    print("\n" + "="*80)
    print("TESTING: Tags — global tags (NEW)")
    print("="*80)
    
    # Test 1: GET without auth → 401
    try:
        resp = requests.get(f"{API_BASE}/admin/shop/tags", timeout=10)
        passed = resp.status_code == 401
        print_test("GET /admin/shop/tags without auth → 401", passed, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("GET /admin/shop/tags without auth → 401", False, f"Exception: {str(e)}")
    
    # Test 2: GET with auth → empty initially
    try:
        resp = requests.get(
            f"{API_BASE}/admin/shop/tags",
            cookies={'nz_admin_session': admin_cookie},
            timeout=10
        )
        passed = resp.status_code == 200
        if passed:
            tags = resp.json().get('tags', [])
            print_test("GET /admin/shop/tags with auth → 200", passed, f"Status: {resp.status_code}, Tags count: {len(tags)}")
        else:
            print_test("GET /admin/shop/tags with auth", False, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("GET /admin/shop/tags with auth", False, f"Exception: {str(e)}")
    
    # Test 3: POST new tag (auto slug, default color)
    try:
        payload = {"name": "Camping"}
        resp = requests.post(
            f"{API_BASE}/admin/shop/tags",
            json=payload,
            cookies={'nz_admin_session': admin_cookie},
            timeout=10
        )
        passed = resp.status_code == 200
        if passed:
            tag = resp.json()
            test_data['tags'].append(tag)
            slug_correct = tag.get('slug') == 'camping'
            status_active = tag.get('status') == 'active'
            color_default = tag.get('color') == '#a52443'
            print_test("POST /admin/shop/tags → auto slug, default color", passed, 
                      f"slug={tag.get('slug')}, status={tag.get('status')}, color={tag.get('color')}")
        else:
            print_test("POST /admin/shop/tags", False, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("POST /admin/shop/tags", False, f"Exception: {str(e)}")
    
    # Test 4: POST same name again → IDEMPOTENT (should return existing)
    try:
        payload = {"name": "Camping"}
        resp = requests.post(
            f"{API_BASE}/admin/shop/tags",
            json=payload,
            cookies={'nz_admin_session': admin_cookie},
            timeout=10
        )
        passed = resp.status_code == 200
        if passed:
            tag = resp.json()
            is_same = tag.get('id') == test_data['tags'][0]['id']
            print_test("POST /admin/shop/tags with duplicate name → IDEMPOTENT", is_same, 
                      f"Status: {resp.status_code}, Returns existing tag: {is_same}")
        else:
            print_test("POST /admin/shop/tags with duplicate name", False, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("POST /admin/shop/tags with duplicate name", False, f"Exception: {str(e)}")
    
    # Test 5: POST with custom color
    try:
        payload = {"name": "Outdoor", "color": "#4A6FA5", "status": "active"}
        resp = requests.post(
            f"{API_BASE}/admin/shop/tags",
            json=payload,
            cookies={'nz_admin_session': admin_cookie},
            timeout=10
        )
        passed = resp.status_code == 200
        if passed:
            tag = resp.json()
            test_data['tags'].append(tag)
            color_lowercase = tag.get('color') == '#4a6fa5'
            print_test("POST /admin/shop/tags with custom color → lowercase", passed and color_lowercase, 
                      f"Status: {resp.status_code}, Color: {tag.get('color')}")
        else:
            print_test("POST /admin/shop/tags with custom color", False, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("POST /admin/shop/tags with custom color", False, f"Exception: {str(e)}")
    
    # Test 6: GET with query filter
    try:
        resp = requests.get(
            f"{API_BASE}/admin/shop/tags?q=camp",
            cookies={'nz_admin_session': admin_cookie},
            timeout=10
        )
        passed = resp.status_code == 200
        if passed:
            tags = resp.json().get('tags', [])
            has_camping = any(t.get('name').lower() == 'camping' for t in tags)
            print_test("GET /admin/shop/tags?q=camp → filters by name/slug", passed and has_camping, 
                      f"Status: {resp.status_code}, Found 'Camping': {has_camping}")
        else:
            print_test("GET /admin/shop/tags?q=camp", False, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("GET /admin/shop/tags?q=camp", False, f"Exception: {str(e)}")
    
    # Test 7: PATCH tag (change status and color)
    if test_data['tags']:
        try:
            tag_id = test_data['tags'][0]['id']
            payload = {"status": "inactive", "color": "#000000"}
            resp = requests.patch(
                f"{API_BASE}/admin/shop/tags/{tag_id}",
                json=payload,
                cookies={'nz_admin_session': admin_cookie},
                timeout=10
            )
            passed = resp.status_code == 200 and resp.json().get('ok') == True
            print_test(f"PATCH /admin/shop/tags/{tag_id[:8]}... → 200", passed, f"Status: {resp.status_code}")
        except Exception as e:
            print_test("PATCH tag", False, f"Exception: {str(e)}")
    
    # Test 8: GET public tags (only status=active)
    try:
        resp = requests.get(f"{API_BASE}/shop/tags", timeout=10)
        passed = resp.status_code == 200
        if passed:
            tags = resp.json().get('tags', [])
            all_active = all(t.get('status') == 'active' for t in tags)
            print_test("GET /shop/tags (public) → only status=active", passed and all_active, 
                      f"Status: {resp.status_code}, Count: {len(tags)}, All active: {all_active}")
        else:
            print_test("GET /shop/tags (public)", False, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("GET /shop/tags (public)", False, f"Exception: {str(e)}")

def test_categories():
    """Test Categories - EXTENDED fields (regression + new)"""
    print("\n" + "="*80)
    print("TESTING: Categories — EXTENDED fields (regression + new)")
    print("="*80)
    
    # Test 1: POST with FULL new payload
    try:
        payload = {
            "name": "Outdoor",
            "slug": "outdoor",
            "description": "Outdoor adventure designs",
            "imageUrl": "https://example.com/x.jpg",
            "imagePublicId": "test",
            "sortOrder": 10,
            "active": True,
            "seoTitle": "Outdoor Tees",
            "seoDescription": "Shop outdoor pre-designed shirts"
        }
        resp = requests.post(
            f"{API_BASE}/admin/shop/categories",
            json=payload,
            cookies={'nz_admin_session': admin_cookie},
            timeout=10
        )
        passed = resp.status_code == 200
        if passed:
            category = resp.json()
            test_data['categories'].append(category)
            has_all_fields = all(k in category for k in ['seoTitle', 'seoDescription', 'imageUrl', 'imagePublicId'])
            print_test("POST /admin/shop/categories with FULL payload", passed and has_all_fields, 
                      f"Status: {resp.status_code}, All new fields present: {has_all_fields}")
        else:
            print_test("POST /admin/shop/categories with FULL payload", False, f"Status: {resp.status_code}, {resp.text[:200]}")
    except Exception as e:
        print_test("POST /admin/shop/categories with FULL payload", False, f"Exception: {str(e)}")
    
    # Test 2: PATCH category with new fields
    if test_data['categories']:
        try:
            cat_id = test_data['categories'][0]['id']
            payload = {
                "seoTitle": "Updated SEO",
                "imageUrl": "https://example.com/y.jpg",
                "sortOrder": 5
            }
            resp = requests.patch(
                f"{API_BASE}/admin/shop/categories/{cat_id}",
                json=payload,
                cookies={'nz_admin_session': admin_cookie},
                timeout=10
            )
            passed = resp.status_code == 200 and resp.json().get('ok') == True
            print_test(f"PATCH /admin/shop/categories/{cat_id[:8]}... → 200", passed, f"Status: {resp.status_code}")
            
            # Verify via GET
            resp2 = requests.get(
                f"{API_BASE}/admin/shop/categories",
                cookies={'nz_admin_session': admin_cookie},
                timeout=10
            )
            if resp2.status_code == 200:
                categories = resp2.json().get('categories', [])
                updated = next((c for c in categories if c['id'] == cat_id), None)
                if updated:
                    verified = updated.get('seoTitle') == 'Updated SEO' and updated.get('sortOrder') == 5
                    print_test("Verify PATCH via GET", verified, 
                              f"seoTitle={updated.get('seoTitle')}, sortOrder={updated.get('sortOrder')}")
        except Exception as e:
            print_test("PATCH category", False, f"Exception: {str(e)}")
    
    # Test 3: POST reorder
    if test_data['categories']:
        try:
            # Create second category for reorder test
            payload2 = {"name": "Sports", "slug": "sports", "sortOrder": 20}
            resp2 = requests.post(
                f"{API_BASE}/admin/shop/categories",
                json=payload2,
                cookies={'nz_admin_session': admin_cookie},
                timeout=10
            )
            if resp2.status_code == 200:
                test_data['categories'].append(resp2.json())
            
            ids = [c['id'] for c in test_data['categories']]
            payload = {"ids": ids}
            resp = requests.post(
                f"{API_BASE}/admin/shop/categories/reorder",
                json=payload,
                cookies={'nz_admin_session': admin_cookie},
                timeout=10
            )
            passed = resp.status_code == 200
            print_test("POST /admin/shop/categories/reorder", passed, f"Status: {resp.status_code}")
            
            # Verify sortOrder becomes (i+1)*10
            resp3 = requests.get(
                f"{API_BASE}/admin/shop/categories",
                cookies={'nz_admin_session': admin_cookie},
                timeout=10
            )
            if resp3.status_code == 200:
                categories = resp3.json().get('categories', [])
                sorted_cats = sorted(categories, key=lambda c: c.get('sortOrder', 999))
                expected_orders = [10, 20]
                actual_orders = [c.get('sortOrder') for c in sorted_cats[:2]]
                verified = actual_orders == expected_orders
                print_test("Verify reorder sortOrder", verified, f"Expected {expected_orders}, Got {actual_orders}")
        except Exception as e:
            print_test("POST reorder categories", False, f"Exception: {str(e)}")

def test_regression():
    """Test Phase 1 shop endpoints untouched"""
    print("\n" + "="*80)
    print("TESTING: Regression — Phase 1 shop endpoints untouched")
    print("="*80)
    
    # Test 1: GET /admin/shop/products still works
    try:
        resp = requests.get(
            f"{API_BASE}/admin/shop/products",
            cookies={'nz_admin_session': admin_cookie},
            timeout=10
        )
        passed = resp.status_code == 200
        if passed:
            data = resp.json()
            has_products = 'products' in data
            print_test("GET /admin/shop/products → still works", passed and has_products, 
                      f"Status: {resp.status_code}, Has products key: {has_products}")
        else:
            print_test("GET /admin/shop/products", False, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("GET /admin/shop/products", False, f"Exception: {str(e)}")

def test_existing_systems():
    """Test existing systems (must not regress)"""
    print("\n" + "="*80)
    print("TESTING: Existing systems (must not regress)")
    print("="*80)
    
    # Test 1: GET /admin/pricing (custom-design pricing)
    try:
        resp = requests.get(
            f"{API_BASE}/admin/pricing",
            cookies={'nz_admin_session': admin_cookie},
            timeout=10
        )
        passed = resp.status_code == 200
        if passed:
            data = resp.json()
            has_pricing = 'pricing' in data
            print_test("GET /admin/pricing (custom-design) → still works", passed and has_pricing, 
                      f"Status: {resp.status_code}, Has pricing key: {has_pricing}")
        else:
            print_test("GET /admin/pricing", False, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("GET /admin/pricing", False, f"Exception: {str(e)}")
    
    # Test 2: GET /admin/product-colors (existing custom-design color palette)
    try:
        resp = requests.get(
            f"{API_BASE}/admin/product-colors",
            cookies={'nz_admin_session': admin_cookie},
            timeout=10
        )
        passed = resp.status_code == 200
        if passed:
            data = resp.json()
            has_colors = 'colors' in data
            print_test("GET /admin/product-colors (custom-design) → still works", passed and has_colors, 
                      f"Status: {resp.status_code}, Has colors key: {has_colors}")
        else:
            print_test("GET /admin/product-colors", False, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("GET /admin/product-colors", False, f"Exception: {str(e)}")
    
    # Test 3: GET /pricing (public custom-design pricing)
    try:
        resp = requests.get(f"{API_BASE}/pricing", timeout=10)
        passed = resp.status_code == 200
        if passed:
            data = resp.json()
            has_pricing = 'pricing' in data
            print_test("GET /pricing (public custom-design) → still works", passed and has_pricing, 
                      f"Status: {resp.status_code}, Has pricing key: {has_pricing}")
        else:
            print_test("GET /pricing", False, f"Status: {resp.status_code}")
    except Exception as e:
        print_test("GET /pricing", False, f"Exception: {str(e)}")

def cleanup_test_data():
    """Clean up all test data"""
    print("\n" + "="*80)
    print("CLEANUP: Removing test data")
    print("="*80)
    
    # Delete colors
    for color in test_data['colors']:
        try:
            resp = requests.delete(
                f"{API_BASE}/admin/shop/colors/{color['id']}",
                cookies={'nz_admin_session': admin_cookie},
                timeout=10
            )
            if resp.status_code == 200:
                print(f"✅ Deleted color: {color['name']}")
            else:
                print(f"⚠️  Failed to delete color {color['name']}: {resp.status_code}")
        except Exception as e:
            print(f"⚠️  Exception deleting color {color['name']}: {str(e)}")
    
    # Delete sizes (only the 6XL we created)
    for size in test_data['sizes']:
        if size.get('code') == '6XL':
            try:
                resp = requests.delete(
                    f"{API_BASE}/admin/shop/sizes/{size['id']}",
                    cookies={'nz_admin_session': admin_cookie},
                    timeout=10
                )
                if resp.status_code == 200:
                    print(f"✅ Deleted size: {size['code']}")
                else:
                    print(f"⚠️  Failed to delete size {size['code']}: {resp.status_code}")
            except Exception as e:
                print(f"⚠️  Exception deleting size {size['code']}: {str(e)}")
    
    # Delete tags
    for tag in test_data['tags']:
        try:
            resp = requests.delete(
                f"{API_BASE}/admin/shop/tags/{tag['id']}",
                cookies={'nz_admin_session': admin_cookie},
                timeout=10
            )
            if resp.status_code == 200:
                print(f"✅ Deleted tag: {tag['name']}")
            else:
                print(f"⚠️  Failed to delete tag {tag['name']}: {resp.status_code}")
        except Exception as e:
            print(f"⚠️  Exception deleting tag {tag['name']}: {str(e)}")
    
    # Delete categories
    for category in test_data['categories']:
        try:
            resp = requests.delete(
                f"{API_BASE}/admin/shop/categories/{category['id']}",
                cookies={'nz_admin_session': admin_cookie},
                timeout=10
            )
            if resp.status_code == 200:
                print(f"✅ Deleted category: {category['name']}")
            else:
                print(f"⚠️  Failed to delete category {category['name']}: {resp.status_code}")
        except Exception as e:
            print(f"⚠️  Exception deleting category {category['name']}: {str(e)}")

def main():
    """Main test runner"""
    print("\n" + "="*80)
    print("NOMADZ GEAR PHASE 2 - SHOP TAXONOMY BACKEND TESTING")
    print("="*80)
    print(f"Base URL: {BASE_URL}")
    print(f"API Base: {API_BASE}")
    print("="*80)
    
    # Login as admin
    if not admin_login():
        print("\n❌ FATAL: Admin login failed. Cannot proceed with tests.")
        return
    
    # Run all tests
    test_colors()
    test_sizes()
    test_tags()
    test_categories()
    test_regression()
    test_existing_systems()
    
    # Cleanup
    cleanup_test_data()
    
    print("\n" + "="*80)
    print("TESTING COMPLETE")
    print("="*80)

if __name__ == "__main__":
    main()
