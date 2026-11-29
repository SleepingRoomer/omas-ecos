"""Régénère l'image de partage (public/img/partage.png, 1200 x 630) à partir de scripts/brand/partage.html.

Usage : python3 scripts/brand/partage.py   (Playwright et Chromium installés)
"""
import asyncio, os
from playwright.async_api import async_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 1200, 'height': 630})
        await pg.goto('file://' + os.path.join(HERE, 'partage.html')); await pg.wait_for_timeout(600)
        await pg.screenshot(path=os.path.join(HERE, '..', '..', 'public', 'img', 'partage.png')); await b.close()
asyncio.run(main())
