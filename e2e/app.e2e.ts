import { expect, test as base, type Page } from '@playwright/test'

/**
 * Fails on any error in the page, and never bothers a public service. Every test gets its own browser,
 * because without a graphics card the frames of the last page keep the next one waiting.
 */
const test = base.extend<{ page: Page }>({
  page: async (
    { playwright, launchOptions, contextOptions, baseURL, locale, viewport },
    use,
    info,
  ) => {
    const browser = await playwright.chromium.launch(launchOptions)
    const page = await browser.newPage({ ...contextOptions, baseURL, locale, viewport })
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route('**/upload.wikimedia.org/**', (route) => route.abort())
    await page.route('**/api/weather', (route) => route.fulfill({ json: { towns: forecast() } }))
    await use(page)
    if (info.status !== info.expectedStatus)
      await page.screenshot({ path: info.outputPath('page.png'), timeout: 60_000 }).catch(() => {})
    await browser.close()
    expect(errors).toEqual([])
  },
})

/** Few roads around it, so a machine without a graphics card draws its map in seconds. */
const LA_PAZ = '030030001'

const isoDay = (ahead: number) => {
  const day = new Date(Date.now() + ahead * 86_400_000)
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-')
}
const clear = (ahead: number, max: number) => ({
  date: isoDay(ahead),
  min: 9,
  max,
  rain: 0,
  gust: 5,
  sky: 'Despejado',
})
/** Mexico City misses tomorrow, and Cuernavaca does not. */
const forecast = () => [
  { lat: 19.4, lon: -99.1, days: [clear(0, 20), clear(2, 22)] },
  { lat: 18.9, lon: -99.2, days: [clear(0, 30), clear(1, 31), clear(2, 32)] },
]

const places = (page: Page) => page.locator('.places li')
const found = async (page: Page) =>
  Number((await page.locator('.summary h2').innerText()).replace(/\D/g, ''))
const push = async (page: Page, slider: string, key: string, times: number) => {
  await page.getByRole('slider', { name: slider }).focus()
  for (let i = 0; i < times; i++) await page.keyboard.press(key)
}

test('more hours and more money reach more places', async ({ page }) => {
  await page.goto('/?horas=2&pesos=600')
  await expect(places(page).first()).toBeVisible()
  const start = await found(page)
  await push(page, 'Horas', 'ArrowRight', 2)
  await expect.poll(() => found(page)).toBeGreaterThan(start)
  const longer = await found(page)
  await push(page, 'Presupuesto', 'ArrowRight', 5)
  await expect.poll(() => found(page)).toBeGreaterThan(longer)
  await expect(page).toHaveURL(/horas=2.5&pesos=850/)
})

test('a place costs the same in the list and on its page, and back closes it', async ({ page }) => {
  await page.goto('/?horas=3&pesos=1200')
  const row = places(page).nth(3)
  await expect(row).toBeVisible()
  const [name] = (await row.locator('.name').innerText()).split('\n')
  const [time, pesos] = (await row.locator('.time').innerText()).split('\n')
  await row.getByRole('button').click()
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible()
  const way = page.locator('.ways button[aria-pressed=true]')
  await expect(way).toContainText(time)
  await expect(way).toContainText(pesos)
  await expect(page.locator('.receipt .total')).toContainText(pesos)
  await expect(page).toHaveURL(/lugar=/)
  await expect(page).toHaveTitle(`${name} · Escapada`)
  // The free road stays free in Google Maps.
  const maps = page.getByRole('link', { name: 'Google Maps' })
  await page.locator('.ways button').last().click()
  const free = await page.locator('.receipt').getByText('Sin casetas').isVisible()
  await expect(maps).toHaveAttribute('href', free ? /avoid=tolls/ : /driving$/)
  await page.goBack()
  await expect(places(page).first()).toBeVisible()
  await expect(page).not.toHaveURL(/lugar=/)
  await expect(page).toHaveTitle('Escapada: ¿a dónde llego?')
})

test('picking a car by its picture changes the bill, and the exact number can still be typed', async ({
  page,
}) => {
  await page.goto('/?horas=3&pesos=1200')
  await expect(places(page).first()).toBeVisible()
  const start = await found(page)
  const suv = page.getByRole('button', { name: 'SUV, 10 km/l' })
  const sedan = page.getByRole('button', { name: 'Sedán, 13 km/l' })
  await expect(suv).toBeHidden()
  await page.getByText('Mi coche').click()
  await expect(sedan).toHaveAttribute('aria-pressed', 'true')
  const typed = page.getByLabel('km por litro')
  await typed.fill('')
  await suv.click()
  await expect(suv).toHaveAttribute('aria-pressed', 'true')
  await expect(sedan).toHaveAttribute('aria-pressed', 'false')
  await expect(typed).toHaveValue('10')
  await expect(page).toHaveURL(/kml=10/)
  await expect.poll(() => found(page)).toBeLessThan(start)
  await typed.fill('17.5')
  await expect(page.locator('.models [aria-pressed=true]')).toHaveCount(0)
  await expect.poll(() => found(page)).toBeGreaterThan(start)
})

test('two people only see what both can reach', async ({ page }) => {
  await page.goto(`/?desde=${LA_PAZ}&horas=4&pesos=2500`)
  await expect(places(page).first()).toBeVisible()
  const alone = await found(page)
  await page.getByRole('button', { name: '¿Nos vemos a medio camino?' }).click()
  await page.keyboard.type('loreto')
  await page.getByRole('option', { name: 'Baja California Sur' }).first().click()
  await expect.poll(() => found(page)).toBeLessThan(alone)
  expect(await found(page)).toBeGreaterThan(0)
  await expect(page).toHaveURL(/con=030090001/)
  await places(page).first().getByRole('button').click()
  await expect(page.locator('.ways')).toHaveCount(2)
  await page.goBack()
  await page.getByRole('button', { name: 'Quitar' }).click()
  await expect.poll(() => found(page)).toBe(alone)
})

test('weather goes by date, not by position', async ({ page }) => {
  await page.goto('/?horas=2&pesos=1000')
  await expect(places(page).first()).toBeVisible()
  await page.locator('.days button').nth(1).click()
  const skies = await page.locator('.places .name small').allInnerTexts()
  expect(skies.length).toBeGreaterThan(0)
  for (const sky of skies) expect(sky).toContain('31°')
})

/** Roads within reach are the only yellow and orange thing on the map. */
async function litPixels(page: Page) {
  const picture = (
    await page.screenshot({ clip: { x: 420, y: 0, width: 480, height: 560 } })
  ).toString('base64')
  return page.evaluate(async (base64) => {
    const answer = await fetch(`data:image/png;base64,${base64}`)
    const bitmap = await createImageBitmap(await answer.blob())
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(bitmap, 0, 0)
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height)
    let lit = 0
    for (let i = 0; i < data.length; i += 4) if (data[i] > 200 && data[i + 2] < 130) lit++
    return lit
  }, picture)
}

/** Each picture makes the browser draw a frame, which takes seconds on a slow machine. */
const expectLitRoads = (page: Page) =>
  expect
    .poll(() => litPixels(page), { intervals: [1000, 5000], timeout: 150_000 })
    .toBeGreaterThan(500)

test('the map comes back after losing the graphics card', async ({ page }) => {
  await page.goto(`/?desde=${LA_PAZ}&horas=3&pesos=2500`)
  await expect(places(page).first()).toBeVisible()
  await expectLitRoads(page)
  await page.locator('.map canvas').evaluate((canvas: HTMLCanvasElement) => {
    const card = canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!
    card.loseContext()
    setTimeout(() => card.restoreContext(), 500)
  })
  // The page keeps working in the meantime.
  await push(page, 'Horas', 'ArrowRight', 1)
  await page.waitForTimeout(1000)
  await expectLitRoads(page)
})

test('without a graphics card there is no map, but the list works, also from the keyboard', async ({
  page,
}) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await page.goto(`/?desde=${LA_PAZ}`)
  await expect(page.getByText('No se pudo dibujar el mapa')).toBeVisible()
  // Enter on an untouched box keeps the town.
  await page.getByRole('combobox').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(new RegExp(LA_PAZ))
  const row = places(page).nth(7).getByRole('button')
  const [name] = (await row.innerText()).split('\n')
  await row.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name, level: 2 })).toBeFocused()
  await page.goBack()
  await expect(row).toBeFocused()
})

test('says so when the engine does not load', async ({ page }) => {
  await page.route('**/assets/worker-*', (route) => route.abort())
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('No se pudo')
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible()
})

test('the list does not wait for a slow map, which can still arrive later', async ({ page }) => {
  let letGo = () => {}
  const held = new Promise<void>((resolve) => (letGo = resolve))
  await page.route('**/assets/maplibre-gl-worker-*', async (route) => {
    await held
    await route.continue()
  })
  await page.goto(`/?desde=${LA_PAZ}&horas=3&pesos=2500`)
  await expect(places(page).first()).toBeVisible()
  await expect(page.getByText('El mapa está tardando')).toBeVisible()
  letGo()
  await expect(page.getByText('El mapa está tardando')).toBeHidden()
  await expectLitRoads(page)
})

test('on a phone, scrolling the list of towns does not pick one', async ({ page }) => {
  const phone = await page
    .context()
    .browser()!
    .newPage({ viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true })
  await phone.route('**/upload.wikimedia.org/**', (route) => route.abort())
  await phone.route('**/api/weather', (route) => route.fulfill({ json: { towns: [] } }))
  await phone.goto(`/?desde=${LA_PAZ}`)
  await expect(places(phone).first()).toBeVisible()
  await phone.getByRole('combobox').tap()
  const puebla = phone.getByRole('option', { name: 'Puebla' }).first()
  const box = (await puebla.boundingBox())!
  const touch = await phone.context().newCDPSession(phone)
  await touch.send('Input.synthesizeScrollGesture', {
    x: box.x + 40,
    y: box.y + box.height / 2,
    yDistance: -120,
    gestureSourceType: 'touch',
  })
  await expect(phone).toHaveURL(new RegExp(LA_PAZ))
  await expect(puebla).toBeVisible()
  await puebla.tap()
  await expect(phone).toHaveURL(/desde=211140001/)
})

test('the language changes on a place without leaving it, and home is not a trip', async ({
  page,
}) => {
  await page.goto(`/?desde=310500001&horas=3&pesos=1500`)
  await expect(places(page).first()).toBeVisible()
  await page.getByRole('button', { name: 'Historia' }).click()
  await expect(places(page).filter({ hasText: /^Mérida/ })).toHaveCount(0)
  await places(page).first().getByRole('button').click()
  await expect(page.getByText('Cómo llegar desde Mérida')).toBeVisible()
  const name = await page.getByRole('heading', { level: 2 }).innerText()
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByText('Getting there from Mérida')).toBeVisible()
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible()
})

test('an island says that the rest is by boat', async ({ page }) => {
  await page.goto(`/?desde=${LA_PAZ}&horas=3&pesos=2500`)
  const island = places(page).filter({ hasText: 'más la lancha' }).first()
  await expect(island).toBeVisible()
  await island.getByRole('button').click()
  await expect(page.getByText('El resto es en lancha')).toBeVisible()
})

test('the status page says who answered', async ({ page }) => {
  await page.goto('/estado.html')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    '¿Funcionan los servicios públicos?',
  )
  await expect(page.getByText('Pronóstico por municipio')).toBeVisible()
  await expect(page.getByText('Sistema de Información Cultural')).toBeVisible()
})
