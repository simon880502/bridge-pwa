import asyncio, json, random
from playwright.async_api import async_playwright
URL='http://127.0.0.1:8787'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        ctx=await b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True)
        pg=await ctx.new_page()
        pg.on('pageerror',lambda e:print('PAGEERR',e))
        await pg.goto(URL); await pg.wait_for_timeout(800)
        await pg.screenshot(path='shots/1home.png')
        await pg.fill('#nameInput','阿明'); import random; await pg.fill('#codeInput',str(random.randint(1000,9999))); await pg.click('#joinBtn')
        await pg.wait_for_timeout(1000); await pg.screenshot(path='shots/2lobby.png')
        await pg.click('#startBtn')
        # wait until my turn to bid
        for i in range(40):
            await pg.wait_for_timeout(500)
            if await pg.is_visible('#bidBox'): break
        await pg.click('#bidLevels button:not([disabled])')
        btns=pg.locator('#bidStrains button:not([disabled])')
        await btns.nth(btns.count and 0).click()
        await pg.wait_for_timeout(200)
        await pg.screenshot(path='shots/3bid.png')
        # play the rest automatically: pass when bidding, play when my turn
        for i in range(400):
            await pg.wait_for_timeout(300)
            if await pg.is_visible('#resultModal'): break
            if await pg.is_visible('#bidBox'):
                await pg.click('#bidBox [data-call="P"]'); continue
            st=await pg.evaluate('S && {turn:S.turn,you:S.you,legal:S.legal,phase:S.phase,n:(S.won[0]+S.won[1])}')
            if st and st['phase']=='playing' and st['turn']==st['you'] and st['legal']:
                c=st['legal'][0]
                if st['n']==3: await pg.screenshot(path='shots/4play.png')
                await pg.click(f'#hand .card[data-c="{c}"]', position={'x':8,'y':30}); await pg.wait_for_timeout(100)
                await pg.click(f'#hand .card[data-c="{c}"]', position={'x':8,'y':30})
        await pg.wait_for_timeout(500)
        await pg.screenshot(path='shots/5result.png')
        await pg.click('#resReplay'); await pg.wait_for_timeout(400)
        for i in range(19): await pg.click('#rpNext')
        await pg.screenshot(path='shots/6replay.png', full_page=True)
        await b.close()
asyncio.run(main())
