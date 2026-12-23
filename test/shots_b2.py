import asyncio, random
from playwright.async_api import async_playwright
URL='http://127.0.0.1:8787'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        ctx=await b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True)
        pg=await ctx.new_page()
        errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(500)
        await pg.fill('#nameInput','阿明'); await pg.fill('#codeInput',str(random.randint(1000,9999))); await pg.click('#joinBtn')
        await pg.wait_for_timeout(800)
        await pg.click('#modePick [data-mode="big2"]'); await pg.wait_for_timeout(300)
        await pg.click('#sizePick [data-n="3"]'); await pg.wait_for_timeout(300)
        await pg.screenshot(path='shots/b1lobby.png')
        await pg.click('#startBtn')
        shot=False; n=0
        for i in range(600):
            await pg.wait_for_timeout(250)
            if await pg.is_visible('#resultModal'): break
            if await pg.is_visible('#b2Box'):
                n+=1
                await pg.click('#b2Hint'); await pg.wait_for_timeout(120)
                if n==3 and not shot:
                    await pg.screenshot(path='shots/b2play.png'); shot=True
                if await pg.is_enabled('#b2Play'): await pg.click('#b2Play')
                else: await pg.click('#b2Pass')
                await pg.wait_for_timeout(200)
        await pg.wait_for_timeout(500)
        await pg.screenshot(path='shots/b3result.png')
        await pg.click('#resReplay'); await pg.wait_for_timeout(300)
        for i in range(12): await pg.click('#rpNext')
        await pg.screenshot(path='shots/b4replay.png', full_page=True)
        print('errors', errs, 'my turns', n)
        await b.close()
asyncio.run(main())
