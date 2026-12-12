---
dossier: 1
environments:
  test: test
  live: production
uiLanguage: en
uses: [company-sso, shell]
productionHosts: [shop.example.com]
destructive: [Place order]
---

# Shop

The online shop. On the test system, orders are deleted every night, and the cart can be filled and
emptied as often as needed. Payment uses the test card the shop's login page names.
