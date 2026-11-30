import { afterEach, describe, expect, it, vi } from "vitest"

import { resolveMapsLink } from "@/lib/actions/location"

vi.mock("@/lib/auth", () => ({
  getAuthUserId: async () => ({ userId: "owner" }),
}))

const mobileShareLink = "https://maps.app.goo.gl/BbUFH98KyoNXfAGm6?g_st=ac"

afterEach(() => vi.unstubAllGlobals())

describe("resolveMapsLink", () => {
  it("resolves a mobile Share → Copy link using the server user agent", async () => {
    const mapsUrl =
      "https://www.google.com/maps/place/Arya+College,+SP-40,+Arya+College+Rd,+RIICO+Industrial+Area,+Kukas,+Rajasthan+302038/data=!4m2!3m1!1s0x396daf9ecab60c6b:0x2c560cacd38b6817!18m1!1e1"
    const fetchMock = vi.fn((_url: string, options: RequestInit) =>
      new Headers(options.headers).has("user-agent")
        ? new Response("App handoff page")
        : Response.redirect(mapsUrl, 302)
    )
    vi.stubGlobal("fetch", fetchMock)

    await expect(resolveMapsLink(mobileShareLink)).resolves.toMatchObject({
      ok: true,
      query:
        "Arya College, SP-40, Arya College Rd, RIICO Industrial Area, Kukas, Rajasthan 302038",
      latitude: null,
      longitude: null,
    })
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      mobileShareLink,
      expect.objectContaining({ redirect: "manual" })
    )
  })

  it("does not follow a redirect outside Google", async () => {
    const fetchMock = vi.fn(() =>
      Response.redirect("https://example.com/maps/place/example", 302)
    )
    vi.stubGlobal("fetch", fetchMock)

    await expect(resolveMapsLink(mobileShareLink)).resolves.toMatchObject({
      ok: false,
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
