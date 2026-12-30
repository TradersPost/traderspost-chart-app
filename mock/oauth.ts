// The sign-in of the mock: the same steps as at TradersPost, with a page that only asks to allow or to refuse. There is no password.
import { createHash, randomUUID } from 'node:crypto'

interface Grant {
    scope: string
    access: string
    refresh: string
}

/** An answer in the way of OAuth. */
export interface OAuthAnswer {
    status: number
    body: Record<string, unknown>
}

const REFUSED: OAuthAnswer = { status: 400, body: { error: 'invalid_grant' } }

export class MockOAuth {
    #issuer: string
    #lifetime: number
    #codes = new Map<string, URLSearchParams>()
    #grants = new Set<Grant>()

    /** `lifetime` is how many seconds an access token lasts. */
    constructor(issuer: string, lifetime: number) {
        this.#issuer = issuer
        this.#lifetime = lifetime
    }

    get metadata() {
        const at = (name: string) => `${this.#issuer}/oauth/${name}`

        return {
            issuer: this.#issuer,
            authorization_endpoint: at('authorize'),
            token_endpoint: at('token'),
            registration_endpoint: at('register'),
            revocation_endpoint: at('revoke'),
            response_types_supported: ['code'],
            grant_types_supported: ['authorization_code', 'refresh_token'],
            code_challenge_methods_supported: ['S256'],
            token_endpoint_auth_methods_supported: ['none'],
            authorization_response_iss_parameter_supported: true,
        }
    }

    /** The page that asks. Only an app on this computer is sent back to. */
    page(asked: URLSearchParams): string | null {
        const back = asked.get('redirect_uri') ?? ''
        if (!URL.canParse(back) || new URL(back).hostname !== '127.0.0.1') {
            return null
        }
        const scopes = (asked.get('scope') ?? '')
            .split(' ')
            .filter(scope => /^[a-z:]+$/.test(scope))
        const code = randomUUID()
        this.#codes.set(code, asked)
        const link = (answer: Record<string, string>) => {
            const url = new URL(back)
            for (const [name, value] of Object.entries({
                ...answer,
                state: asked.get('state') ?? '',
                iss: this.#issuer,
            })) {
                url.searchParams.set(name, value)
            }

            return url.href.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
        }

        return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Mock sign-in</title>
<style>body{font:16px/1.5 system-ui;max-width:26em;margin:15vh auto;padding:0 1em}a{display:inline-block;margin-right:1em}</style>
<h1>Mock sign-in</h1>
<p>This page is part of the demo and runs on this computer. It is not TradersPost, and there is no account and no password.</p>
<p>The app asks for:</p><ul>${scopes.map(scope => `<li><code>${scope}</code></li>`).join('')}</ul>
<p><a href="${link({ code })}">Allow</a> <a href="${link({ error: 'access_denied' })}">Refuse</a></p></html>`
    }

    token(sent: URLSearchParams): OAuthAnswer {
        if (sent.get('grant_type') === 'refresh_token') {
            const grant = [...this.#grants].find(
                ({ refresh }) => refresh === sent.get('refresh_token'),
            )
            if (grant === undefined) {
                return REFUSED
            }
            this.#grants.delete(grant)

            return this.#grant(grant.scope)
        }
        const code = sent.get('code') ?? ''
        const asked = this.#codes.get(code)
        this.#codes.delete(code)
        const challenge = createHash('sha256')
            .update(sent.get('code_verifier') ?? '')
            .digest('base64url')
        const isRight =
            asked?.get('code_challenge') === challenge &&
            asked.get('redirect_uri') === sent.get('redirect_uri')

        return isRight ? this.#grant(asked.get('scope') ?? '') : REFUSED
    }

    revoke(token: string | null): void {
        for (const grant of this.#grants) {
            if ([grant.access, grant.refresh].includes(token ?? '')) {
                this.#grants.delete(grant)
            }
        }
    }

    /** What the owner of a token may do, or null when it is over. */
    scopesOf(token: string): string[] | null {
        const grant = [...this.#grants].find(({ access }) => access === token)

        return grant?.scope.split(' ') ?? null
    }

    #grant(scope: string): OAuthAnswer {
        const grant = {
            scope,
            access: `mock-access-${randomUUID()}`,
            refresh: `mock-refresh-${randomUUID()}`,
        }
        this.#grants.add(grant)

        return {
            status: 200,
            body: {
                access_token: grant.access,
                refresh_token: grant.refresh,
                token_type: 'Bearer',
                expires_in: this.#lifetime,
                scope,
            },
        }
    }
}
