import {test,expect} from "@playwright/test";
import {practiceTools,toolPath} from "../../lib/practice";

test.beforeEach(async ({ page }) => {
  await page.route(/connect\.facebook\.net|www\.facebook\.com\/tr|\/[^/]+\/(script\.js|view)(\?|$)/, route=>route.abort());
});

for (const width of [360,1366]) {
  test("free practice journey on "+width+"px",async({page})=>{
    await page.setViewportSize({width,height:860});
    const leaks:string[]=[];
    const errors:string[]=[];
    page.on("pageerror",err=>errors.push(err.message));
    page.on("request",r=>{if((r.url()+(r.postData()??"")).includes("ZEBRATEST9765"))leaks.push(r.resourceType());});
    await page.goto("/tools");
    await expect(page.locator(".pt-card")).toHaveCount(6);
    for(const tool of practiceTools){
      const path=toolPath(tool);
      await page.goto(path);
      await expect(page.locator("h1")).toHaveText(tool.title);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href","https://www.interviewwin.live"+path);
      const form=page.locator(".pt-work");
      const submit=form.locator('[type=submit]');
      if(tool.slug==="mock-interview"){
        await form.locator("select").selectOption({label:"Data analyst"});
        await submit.click();
        await form.locator("textarea").fill("I tested SQL because ZEBRATEST9765 was inconsistent.");
        await submit.click();
        await expect(form).toContainText("You mentioned");
        await form.locator("textarea").fill("I checked 20 records.");
        await submit.click();
        await form.getByText("Back",{exact:true}).click();
        await expect(form.locator("textarea")).toHaveValue("I checked 20 records.");
        await form.getByText("Back",{exact:true}).click();
        await form.locator("textarea").fill("I helped 30 users.");
        await submit.click();
        await expect(form.locator("textarea")).toHaveValue("");
        await expect(form).toContainText("check those numbers");
        await form.locator("textarea").fill("I checked every record against the roster.");
        await submit.click();
        await form.locator("textarea").fill("I would compare the date filters.");
      }else{
        await form.getByText("Use an example").click();
        const first=form.locator("textarea").first();
        await first.fill((await first.inputValue())+" ZEBRATEST9765");
      }
      await submit.click();
      const result=form.getByRole("region",{name:"Practice result"});
      await expect(result).toBeVisible();
      await expect(result.locator("li").first()).not.toBeEmpty();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      await form.getByText("Reset",{exact:true}).click();
      await expect(result).toHaveCount(0);
      if(tool.slug!=="mock-interview")await expect(form.locator("textarea").first()).toHaveValue("");
    }
    expect(errors).toEqual([]);
    expect(leaks).toEqual([]);
  });
}
test("practice guidance stays readable without JavaScript",async({browser,baseURL})=>{
  const page=await browser.newPage({baseURL,javaScriptEnabled:false});
  await page.goto("/blog/peer-interview-workshop");
  await expect(page.locator(".blog-prose h2").first()).toBeVisible();
  await expect(page.locator('.blog-product a[href^="/tools/"]')).toHaveCount(1);
  await page.close();
});
