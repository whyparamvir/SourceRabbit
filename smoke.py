"""Browser walk-through with saved examples only: no AI calls. Usage: python smoke.py [URL] [SCREENSHOT_DIR]"""
import sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8073/"
OUT = sys.argv[2] if len(sys.argv) > 2 else ""


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        for size in (1280, 860), (390, 844):
            errors, page = [], browser.new_page(viewport=dict(width=size[0], height=size[1]))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(URL); page.wait_for_selector("#mine button", state="attached")

            def settle():
                page.wait_for_selector("#go:not([disabled])"); page.wait_for_timeout(500)

            def shot(name):
                if OUT: page.screenshot(path=f"{OUT}/{name}-{size[0]}.png", full_page=True)

            def side(selector):
                if size[0] < 860: page.click("[data-menu]"); page.wait_for_timeout(250)
                page.click(selector)
            side("[data-open=sample-riverloom]"); settle()
            for stage, want in ("08:50", "Not proven yet"), ("08:56", "The records say otherwise"), ("08:59", "The records say otherwise"):
                page.click(f"[data-stage='{stage}']"); settle()
                assert page.inner_text(".verdict b") == want, stage
            assert "fell 5%, from 20,000 to 19,000" in page.inner_text(".say p")
            assert page.locator(".trail li").count() == 5
            body = page.inner_text("#result"); assert "A figure was corrected" in body and "What the University letter proves" in body and "How the engine decided" in body and "Same verdict, but the result moves to −20%" in body; shot("final")
            page.click(".alt summary"); page.click("text=East mill used 40% less water per metre of cloth"); settle()
            assert page.inner_text(".verdict b") == "Backed by the records" and "asks a different question" in page.inner_text("#result")
            page.click("#v-sources"); assert page.locator(".lib li").count() == 12
            assert page.inner_text(".group h2 >> nth=0").startswith("Original records")
            side("[data-new]"); page.fill("#dn", "Sleep"); page.keyboard.press("Enter")
            page.click("#t-research"); page.click("text=Does screen time harm"); settle()
            assert page.locator(".point").count() >= 3; shot("research")
            page.locator("[data-keep]").first.click(); page.click("#v-sources"); assert page.locator(".lib li").count() == 1
            page.click("#v-history"); page.click("[data-again]"); page.wait_for_selector(".point")
            page.reload(); page.wait_for_selector("#mine button", state="attached"); assert page.inner_text("#projectName") == "Sleep"
            assert page.evaluate("document.documentElement.scrollWidth") <= size[0], "sideways scroll"
            assert not errors, errors
            print(size, "ok"); page.close()
        browser.close()


main()
