"""Isolated browser regression: use the actual review demo, with synthetic
additional reading and no outbound traffic. No actual accounts or stored
learner data, no hybrid claims, no real translation/audio verification.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[2]
html = (root / "review-demo.html").read_text(encoding="utf8")
marker = "const demoVocab={};"
assert html.count(marker) == 1, "The synthetic demo injection point changed"
html = html.replace(marker, """demoLessons.push({id:"qa-homographs",title:"Recognition QA",
text:"Ayer fui al mercado. Mi hermano fue médico durante diez años. Como fruta fresca todas las mañanas. Mi hermano habla como mi padre. El regalo es para ti.",createdAt:demoNow});\n"""+marker, 1)
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=["--no-sandbox"])
    for width,height in [(1440,900),(390,844)]:
        page=browser.new_page(viewport={"width":width,"height":height})
        errors=[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        def route(r):
            if r.request.url.startswith("http://lola.test/"):
                r.fulfill(body=html,content_type="text/html")
            else:
                r.abort()
        page.route("**/*",route)
        page.goto("http://lola.test/#context")
        page.locator("#contextSearch").wait_for()
        def search(term):
            page.locator("#contextSearch").fill(term)
            page.locator("#contextFind").click()
            expect(page.locator("#contextSummary")).to_be_visible()
        def choose_tense(tense):
            if not page.locator(f'#contextTense option[value="{tense}"]').count():
                page.locator("#contextAllTenses").click()
            page.locator("#contextTense").select_option(tense)
        page.locator("#contextSourceFilter").select_option("lessons")
        search("ir")
        choose_tense("preterite")
        results=page.locator("#contextResults")
        expect(results).to_contain_text("Ayer fui al mercado")
        expect(results).not_to_contain_text("Mi hermano fue médico")
        search("ser")
        choose_tense("preterite")
        expect(results).to_contain_text("Mi hermano fue médico")
        expect(results).not_to_contain_text("Ayer fui al mercado")
        search("hablar")
        choose_tense("present")
        expect(results).to_contain_text("habla")
        page.locator("#contextSourceFilter").select_option("flashcards")
        expect(results).not_to_contain_text("Recognition QA")
        page.locator("#contextSourceFilter").select_option("all")
        expect(page.locator("#contextClear")).to_be_enabled()
        page.locator("#contextClear").click()
        expect(page.locator("#contextIdle")).to_be_visible()
        expect(results).to_be_empty()
        search("ir")
        expect(page.locator("#contextResults")).to_contain_text("voy")
        assert page.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"), f"Horizontal overflow at {width}px"
        assert not errors, errors
        page.close()
        print(f"PASS demo homographs, source filter, clearing, new lookup and no overflow at {width}px")
    browser.close()
