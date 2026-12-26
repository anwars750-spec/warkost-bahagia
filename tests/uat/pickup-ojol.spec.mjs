import {test,expect} from "@playwright/test";

test.skip(process.env.WARKOST_DIRECT_DELIVERY_ENABLED !== "false", "Requires isolated pickup-only UAT");
test("Pickup Ojol is separate, does not quote delivery, and creates a synthetic QRIS checkout", async ({page,baseURL}) => {
  const origin=new URL(baseURL).origin;
  test.skip(new URL(origin).hostname!=="127.0.0.1","Loopback fixture only");
  const login=await page.request.post(origin+"/api/login",{headers:{Origin:origin},data:{identifier:"customer@warkost.local",password:process.env.SEED_DEMO_PASSWORD}});
  expect(login.ok()).toBeTruthy();
  const cookie=login.headers()["set-cookie"]?.match(/wb_session=([^;]+)/)?.[1];
  expect(cookie).toBeTruthy();
  await page.context().addCookies([{name:"wb_session",value:cookie,url:origin,httpOnly:true,secure:false}]);
  const paths=[];
  page.on("request",r=>paths.push(new URL(r.url()).pathname));
  await page.goto("/");
  await page.locator(".customer-product").filter({hasText:"Nasi Goreng Warkost"}).click();
  if(page.viewportSize().width<=620)
    await page.getByRole("navigation",{name:"Navigasi pelanggan",exact:true}).getByRole("button",{name:"Keranjang",exact:true}).click();
  else await page.getByRole("button",{name:"Buka keranjang",exact:true}).click();
  await page.getByRole("dialog",{name:"Ringkasan keranjang"}).getByRole("button",{name:"Lanjut ke checkout"}).click();
  const card=page.getByRole("group",{name:"Cara menerima pesanan"});
  await expect(card.getByRole("button")).toHaveCount(2);
  await expect(card.getByText("Dikirim ke lokasi")).toHaveCount(0);
  await card.getByRole("button",{name:/Pickup Ojol/}).click();
  await expect(page.getByText("OJOL DIPESAN SENDIRI",{exact:true})).toBeVisible();
  await expect(page.locator(".delivery-checkout-card")).toHaveCount(0);
  await card.getByRole("button",{name:/Ambil di tempat/}).click();
  await expect(page.getByText("GRATIS · TANPA ONGKIR",{exact:true})).toBeVisible();
  await card.getByRole("button",{name:/Pickup Ojol/}).click();
  await expect(page.getByText("OJOL DIPESAN SENDIRI",{exact:true})).toBeVisible();
  expect(paths.some(p=>p==="/api/delivery/quote"||p==="/api/location/autocomplete")).toBeFalsy();
  await expect(page.locator('input[name="method"][value="QRIS"]')).toBeChecked();
  await expect(page.locator('input[name="method"][value="CASH"]')).toHaveCount(0);
  const response=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/checkout"&&r.request().method()==="POST");
  await page.getByRole("button",{name:"Buat Pesanan",exact:true}).click();
  const created=await response;
  expect(created.status()).toBe(201);
  expect(await created.json()).toMatchObject({pickupMethod:"OJOL",deliveryFee:0,payment:{method:"QRIS",provider:"LOCAL_SIMULATION"}});
});
