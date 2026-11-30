"use server"

import { z } from "zod"

import { getAuthUserId } from "@/lib/auth"
import {
  isGoogleHost,
  isGoogleMapsShortLink,
  isGoogleMapsUrl,
  parseMapInput,
  type ParsedMapLocation,
} from "@/lib/portfolio/location"

const MAX_HOPS = 3
const TIMEOUT_MS = 10000
const mapsLinkInput = z.string().trim().min(1).max(4096)

export type ResolveMapsLinkResult =
  ({ ok: true } & ParsedMapLocation) | { ok: false; error: string }

async function fetchHop(url: string) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    // Google may serve an app handoff page instead of a redirect to browsers.
    return await fetch(url, {
      redirect: "manual",
      cache: "no-store",
      signal: controller.signal,
    })
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Expands a `maps.app.goo.gl` share link into a place and pin. Read-only: it
 * never writes to the portfolio, so it cannot bypass revision checks.
 */
export async function resolveMapsLink(
  input: string
): Promise<ResolveMapsLinkResult> {
  const { userId } = await getAuthUserId()
  if (!userId) {
    return { ok: false, error: "Your session has expired. Sign in again." }
  }

  const inputResult = mapsLinkInput.safeParse(input)
  if (!inputResult.success || !isGoogleMapsUrl(inputResult.data)) {
    return {
      ok: false,
      error:
        "That link isn't a Google Maps link. Copy the link from Google Maps, or type your address instead.",
    }
  }
  const value = inputResult.data

  const direct = parseMapInput(value)
  if (direct.ok) return direct

  if (!isGoogleMapsShortLink(value)) {
    return { ok: false, error: direct.error }
  }

  let current: URL
  try {
    current = new URL(value)
  } catch {
    return {
      ok: false,
      error: "That link couldn't be read. Try copying it again.",
    }
  }

  for (let hop = 0; hop < MAX_HOPS; hop += 1) {
    if (!canFetchMapsUrl(current)) break

    let response: Response
    try {
      response = await fetchHop(current.toString())
    } catch (error) {
      const timedOut =
        error instanceof Error &&
        (error.name === "AbortError" || /abort/i.test(error.message))
      return {
        ok: false,
        error: timedOut
          ? "Google Maps took too long to answer. Try again, or enter your business name and address."
          : "We couldn't reach Google Maps. Try again, or enter your business name and address.",
      }
    }

    const location = response.headers.get("location")
    await response.body?.cancel().catch(() => {})
    if (response.status < 300 || response.status >= 400) break
    if (!location) break

    let next: URL
    try {
      next = new URL(location, current)
    } catch {
      break
    }

    if (!canFetchMapsUrl(next)) {
      return {
        ok: false,
        error:
          "That share link leads somewhere unexpected. Copy a new link from Google Maps, or enter your business name and address.",
      }
    }

    current = next
    const parsed = parseMapInput(current.toString())
    if (parsed.ok) return parsed
  }

  return {
    ok: false,
    error:
      "We couldn't read that link. In Google Maps, tap Share → Copy link and try again, or enter your business name and address.",
  }
}

function canFetchMapsUrl(url: URL) {
  return (
    (url.protocol === "https:" || url.protocol === "http:") &&
    !url.username &&
    !url.password &&
    !url.port &&
    isGoogleHost(url.hostname)
  )
}
