"use strict";
/**
 * OAuth2 Authorization-Code flow client for Google and Facebook.
 * Confirmed profiles are normalized into { externalId, provider, email, name, picture }.
 * Tokens (id_token / userinfo) are fetched strictly server-side.
 */

async function exchangeProviderToken(cfg) {
  // Returns an object with two methods: profile() and authUri()
  return {
    authUri(redirectUri, state, scope) {
      const params = new URLSearchParams({
        client_id: cfg.clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: scope || "openid email profile",
        state,
        access_type: "online",
        prompt: "consent",
      });
      return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
    },
    async profile(code, redirectUri) {
      const tokenResp = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
        }),
      });
      const token = await tokenResp.json();
      if (!tokenResp.ok || !token.access_token) throw new Error("Google token exchange failed");

      const userResp = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { authorization: `Bearer ${token.access_token}` },
      });
      const me = await userResp.json();
      if (!userResp.ok || !me.sub) throw new Error("Google userinfo failed");

      return {
        externalId: me.sub,
        provider: "google",
        email: me.email || "",
        name: me.name || me.given_name || "",
        picture: me.picture || "",
        verified: me.email_verified !== false,
      };
    },
  };
}

module.exports = {
  google(opts) {
    return {
      authUri(redirectUri, state) {
        const params = new URLSearchParams({
          client_id: opts.clientId,
          redirect_uri: redirectUri,
          response_type: "code",
          scope: "openid email profile",
          state,
          access_type: "online",
          prompt: "consent",
        });
        return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
      },
      async profile(code, redirectUri) {
        const tokenResp = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            code,
            client_id: opts.clientId,
            client_secret: opts.clientSecret,
            redirect_uri: redirectUri,
            grant_type: "authorization_code",
          }).toString(),
        });
        const token = await tokenResp.json();
        if (!tokenResp.ok || !token.access_token) throw new Error("Google token exchange failed");

        const userResp = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
          headers: { authorization: `Bearer ${token.access_token}` },
        });
        const me = await userResp.json();
        if (!userResp.ok || !me.sub) throw new Error("Google userinfo failed");
        return {
          externalId: me.sub,
          provider: "google",
          email: me.email || "",
          name: me.name || me.given_name || "",
          picture: me.picture || "",
          verified: me.email_verified !== false,
        };
      },
    };
  },

  facebook(opts) {
    return {
      clientId: opts.appId,
      authUri(redirectUri, state) {
        const params = new URLSearchParams({
          client_id: opts.appId,
          redirect_uri: redirectUri,
          response_type: "code",
          scope: "email,public_profile",
          state,
        });
        return `https://www.facebook.com/v19.0/dialog/oauth?${params.toString()}`;
      },
      async profile(code, redirectUri) {
        const tokenResp = await fetch("https://graph.facebook.com/v19.0/oauth/access_token", {
          method: "POST",
          body: new URLSearchParams({
            client_id: opts.appId,
            client_secret: opts.appSecret,
            redirect_uri: redirectUri,
            code,
          }).toString(),
        });
        const token = await tokenResp.json();
        if (!tokenResp.ok || !token.access_token) throw new Error("Facebook token exchange failed");

        const fields = "id,name,email,picture.type(large)";
        const userResp = await fetch(
          `https://graph.facebook.com/v19.0/me?fields=${fields}&access_token=${token.access_token}`
        );
        const me = await userResp.json();
        if (!userResp.ok || !me.id) throw new Error("Facebook profile failed");
        return {
          externalId: me.id,
          provider: "facebook",
          email: me.email || "",
          name: me.name || "",
          picture: (me.picture && me.picture.data && me.picture.data.url) || "",
          verified: false,
        };
      },
    };
  },
};