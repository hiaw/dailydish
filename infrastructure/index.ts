import * as pulumi from '@pulumi/pulumi';
import * as cloudflare from '@pulumi/cloudflare';

const config = new pulumi.Config();
const zoneName = config.require('cloudflare:zone-name');

const zone = cloudflare.getZoneOutput({ name: zoneName });

// DNS for frontend
new cloudflare.Record('app', {
  zoneId: zone.zoneId,
  name: 'app',
  value: 'dailydish-web.pages.dev',
  type: 'CNAME',
  proxied: true,
});

// DNS for API gateway
new cloudflare.Record('api', {
  zoneId: zone.zoneId,
  name: 'api',
  value: 'dailydish-api.fly.dev',
  type: 'CNAME',
  proxied: false,
});

// DNS for Better Auth callback
new cloudflare.Record('auth', {
  zoneId: zone.zoneId,
  name: 'auth',
  value: 'dailydish-api.fly.dev',
  type: 'CNAME',
  proxied: false,
});

export const apiUrl = 'https://api.dailydish.com';
export const frontendUrl = 'https://app.dailydish.com';
