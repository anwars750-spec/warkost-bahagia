import {test,expect,request as apiRequest} from "@playwright/test";
import {randomUUID} from "node:crypto";

test.skip(process.env.WARKOST_DIRECT_DELIVERY_ENABLED !== "false", "Requires isolated pickup-only UAT");
test("Pickup Ojol is separate, does not quote delivery, and creates a synthetic QRIS checkout", async ({page,baseURL}) => {
  test.setTimeout(120_000);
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
  const benefits=page.locator(".customer-hero .hero-benefits");
  await expect(benefits).toBeVisible();
  await expect(benefits.getByText(/Gratis Ongkir/i)).toHaveCount(0);
  await expect(benefits.locator(":scope > span")).toHaveCount(2);
  await expect(benefits.getByText(/Menu Lezat/i)).toBeVisible();
  await expect(benefits.getByText(/Pesanan Aman/i)).toBeVisible();
  await expect.poll(()=>benefits.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(2);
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
  const order=await created.json();
  expect(order).toMatchObject({pickupMethod:"OJOL",deliveryFee:0,payment:{method:"QRIS",provider:"LOCAL_SIMULATION"}});
  const id=order.id, code="WB"+String(id).padStart(6,"0");
  const customerHeaders={Cookie:"wb_session="+cookie,Origin:origin};
  const paid=await page.request.post(origin+"/api/payment/demo-complete",{headers:customerHeaders,data:{orderId:id}});
  expect(paid.status()).toBe(200);
  const isolated=await apiRequest.newContext({baseURL:origin});
  try {
    const roleHeaders=async(role)=>{
      const response=await isolated.post("/api/login",{headers:{Origin:origin},data:{identifier:role+"@warkost.local",password:process.env.SEED_DEMO_PASSWORD}});
      expect(response.status()).toBe(200);
      return {Cookie:response.headers()["set-cookie"].split(";")[0],Origin:origin};
    };
    const admin=await roleHeaders("admin"), kitchen=await roleHeaders("kitchen");
    const shift=await isolated.get("/api/admin-cash-control",{headers:admin});
    expect(shift.status()).toBe(200);
    if(!(await shift.json()).current_shift){
      const owner=await roleHeaders("owner"),pin="173682";
      const op=await isolated.post("/api/owner-admin-operators",{headers:owner,data:{action:"CREATE",name:"Pickup proof UAT "+randomUUID().slice(0,8),pin}});
      expect(op.status()).toBe(201);
      const started=await isolated.post("/api/admin-cash-control",{headers:admin,data:{action:"START_SHIFT",operatorId:(await op.json()).id,pin}});
      expect(started.status()).toBe(200);
    }
    const list=await isolated.get("/api/orders",{headers:admin});
    expect(list.status()).toBe(200);
    if((await list.json()).orders.find(o=>o.id===id).status==="PENDING"){
      expect((await isolated.post("/api/status",{headers:admin,data:{orderId:id,status:"CONFIRMED"}})).status()).toBe(200);
    }
    for(const status of ["PREPARING","READY"]){
      const changed=await isolated.post("/api/station-status",{headers:kitchen,data:{orderId:id,status}});
      expect(changed.status()).toBe(200);
    }
    const rejected=await isolated.post("/api/pickup-complete",{headers:admin,data:{orderId:id}});
    expect(rejected.status()).toBe(409);
    // Real signed staff session, only Secure transport relaxed on loopback.
    await page.context().clearCookies();
    await page.context().addCookies([{name:"wb_session",value:admin.Cookie.slice("wb_session=".length),url:origin,httpOnly:true,secure:false}]);
    await page.goto("/");
    const shiftDialog=page.getByRole("dialog",{name:"Setoran dan Shift Admin",exact:true});
    await expect(page.locator("body")).not.toHaveClass(/admin-shift-gate-(checking|locked)/);
    if(await shiftDialog.isVisible()) await shiftDialog.getByRole("button",{name:"Tutup",exact:true}).click();
    const row=page.locator("article.admin-order-card").filter({hasText:code});
    const capture=row.getByRole("region",{name:"Foto bukti Pickup Ojol"});
    const finish=capture.getByRole("button",{name:"Simpan Foto & Selesaikan Pickup Ojol",exact:true});
    await expect(capture).toBeVisible();
    await expect(finish).toBeDisabled();
    await capture.locator('input[type="file"]').setInputFiles("public/demo/nasi-goreng-warkost.webp");
    await expect(capture.getByAltText("Pratinjau foto bukti Pickup Ojol")).toBeVisible();
    await expect(finish).toBeEnabled();
    const done=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/pickup-complete"&&r.request().method()==="POST");
    await finish.click();
    const response=await done;
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({status:"DELIVERED",pickupMethod:"OJOL"});
    await expect.poll(async()=>{
      const r=await isolated.get("/api/order-items?id="+id,{headers:customerHeaders});
      expect(r.status()).toBe(200);
      return (await r.json()).pickupProof?.image_url;
    }).toMatch(/^\/api\/media\//);
    const proof=(await (await isolated.get("/api/order-items?id="+id,{headers:customerHeaders})).json()).pickupProof;
    expect((await isolated.get(proof.image_url,{headers:kitchen})).status()).toBe(404);
    const anonymous=await apiRequest.newContext({baseURL:origin});
    try { expect((await anonymous.get(proof.image_url)).status()).toBe(404); }
    finally { await anonymous.dispose(); }
    const read=await isolated.get(proof.image_url,{headers:customerHeaders});
    expect(read.status()).toBe(200); expect(read.headers()["cache-control"]).toBe("private, no-store");
    await page.context().clearCookies();
    await page.context().addCookies([{name:"wb_session",value:cookie,url:origin,httpOnly:true,secure:false}]);
    await page.goto("/");
    if(page.viewportSize().width<=620) await page.getByRole("navigation",{name:"Navigasi pelanggan",exact:true}).getByRole("button",{name:"Akun",exact:true}).click();
    else await page.locator("header").getByRole("button",{name:"Akun",exact:true}).click();
    await page.getByRole("dialog",{name:"Menu akun"}).getByRole("button",{name:"Riwayat",exact:true}).click();
    const evidence=page.locator("article.customer-order-card").filter({hasText:code}).getByRole("region",{name:"Bukti Pickup Ojol"});
    await expect(evidence).toBeVisible();
    const img=evidence.getByAltText("Foto bukti serah terima pesanan ke ojol");
    await expect(img).toBeVisible();
    await expect.poll(()=>img.evaluate(el=>el.complete && el.naturalWidth>0)).toBe(true);
    await expect(evidence).toContainText("WIB");
  } finally { await isolated.dispose(); }
});
