import { Resend } from 'resend';

let _resend: Resend | null = null;

function getResend(): Resend {
  if (!_resend) {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) throw new Error('RESEND_API_KEY environment variable is not set');
    _resend = new Resend(apiKey);
  }
  return _resend;
}

const FROM_EMAIL =
  process.env.RESEND_FROM_EMAIL ?? 'DailyDish <chef@dailydish.com>';

const BRAND_COLOR = '#1B4332';
const DASHBOARD_URL = 'https://app.dailydish.com/dashboard';
const CANCEL_DELETION_URL = 'https://app.dailydish.com/settings/cancel-deletion';

function baseLayout(content: string): string {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background-color:#f9fafb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f9fafb;padding:32px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:8px;overflow:hidden;">
        <tr><td style="background-color:${BRAND_COLOR};padding:24px 32px;">
          <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:700;">DailyDish</h1>
        </td></tr>
        <tr><td style="padding:32px;">
          ${content}
        </td></tr>
        <tr><td style="padding:16px 32px;background-color:#f3f4f6;text-align:center;">
          <p style="margin:0;color:#6b7280;font-size:12px;">&copy; ${new Date().getFullYear()} DailyDish. All rights reserved.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function button(text: string, url: string): string {
  return `<a href="${url}" style="display:inline-block;background-color:${BRAND_COLOR};color:#ffffff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600;font-size:14px;">${text}</a>`;
}

export async function sendWelcomeEmail(to: string, name: string) {
  return getResend().emails.send({
    from: FROM_EMAIL,
    to,
    subject: 'Welcome to DailyDish! Your AI Chef is Ready 🍳',
    html: baseLayout(`
      <h2 style="margin:0 0 16px;color:${BRAND_COLOR};font-size:20px;">Welcome, ${name}!</h2>
      <p style="color:#374151;font-size:15px;line-height:1.6;">
        We're thrilled to have you on board. Your personal AI Chef is ready to create
        customized meal plans, generate grocery lists, and help you cook delicious meals
        every day.
      </p>
      <p style="color:#374151;font-size:15px;line-height:1.6;">Here's what to expect:</p>
      <ul style="color:#374151;font-size:15px;line-height:1.8;padding-left:20px;">
        <li>Personalized meal plans tailored to your preferences</li>
        <li>Smart grocery lists organized by store section</li>
        <li>Step-by-step cooking guidance from your AI Chef</li>
      </ul>
      <p style="margin:24px 0;">${button('Go to Dashboard', DASHBOARD_URL)}</p>
    `),
  });
}

export async function sendGroceryListEmail(
  to: string,
  name: string,
  groceryList: string,
) {
  return getResend().emails.send({
    from: FROM_EMAIL,
    to,
    subject: 'Your Personalized Grocery List is Ready 🛒',
    html: baseLayout(`
      <h2 style="margin:0 0 16px;color:${BRAND_COLOR};font-size:20px;">Your Grocery List, ${name}</h2>
      <p style="color:#374151;font-size:15px;line-height:1.6;">
        Here's your personalized grocery list, organized by store section for easy shopping:
      </p>
      <div style="background-color:#f9fafb;border:1px solid #e5e7eb;border-radius:6px;padding:20px;margin:16px 0;white-space:pre-wrap;font-size:14px;color:#374151;line-height:1.7;">
${groceryList}
      </div>
      <p style="margin:24px 0;">${button('View on Dashboard', DASHBOARD_URL)}</p>
    `),
  });
}

export async function sendMealPlanEmail(
  to: string,
  name: string,
  mealPlan: string,
) {
  return getResend().emails.send({
    from: FROM_EMAIL,
    to,
    subject: "Today's Meal Plan 🍽️",
    html: baseLayout(`
      <h2 style="margin:0 0 16px;color:${BRAND_COLOR};font-size:20px;">Today's Meal Plan for ${name}</h2>
      <p style="color:#374151;font-size:15px;line-height:1.6;">
        Your AI Chef has prepared today's meal plan with estimated prep times:
      </p>
      <div style="background-color:#f9fafb;border:1px solid #e5e7eb;border-radius:6px;padding:20px;margin:16px 0;white-space:pre-wrap;font-size:14px;color:#374151;line-height:1.7;">
${mealPlan}
      </div>
      <p style="margin:24px 0;">${button('View Full Plan', DASHBOARD_URL)}</p>
    `),
  });
}

export async function sendDeletionConfirmationEmail(
  to: string,
  name: string,
  deletionDate: string,
) {
  return getResend().emails.send({
    from: FROM_EMAIL,
    to,
    subject: 'Account Deletion Requested — DailyDish',
    html: baseLayout(`
      <h2 style="margin:0 0 16px;color:${BRAND_COLOR};font-size:20px;">Deletion Request Received</h2>
      <p style="color:#374151;font-size:15px;line-height:1.6;">
        Hi ${name}, we've received your request to delete your DailyDish account.
      </p>
      <p style="color:#374151;font-size:15px;line-height:1.6;">
        Your account and all associated data will be permanently deleted on
        <strong>${deletionDate}</strong>.
      </p>
      <p style="color:#374151;font-size:15px;line-height:1.6;">
        If you change your mind, you can cancel this request at any time before that date.
      </p>
      <p style="margin:24px 0;">${button('Cancel Deletion', CANCEL_DELETION_URL)}</p>
    `),
  });
}

export async function sendDeletionReminderEmail(
  to: string,
  name: string,
  daysRemaining: number,
) {
  return getResend().emails.send({
    from: FROM_EMAIL,
    to,
    subject: `Your DailyDish account will be deleted in ${daysRemaining} days`,
    html: baseLayout(`
      <h2 style="margin:0 0 16px;color:${BRAND_COLOR};font-size:20px;">Deletion Reminder</h2>
      <p style="color:#374151;font-size:15px;line-height:1.6;">
        Hi ${name}, this is a reminder that your DailyDish account is scheduled for deletion
        in <strong>${daysRemaining} day${daysRemaining === 1 ? '' : 's'}</strong>.
      </p>
      <p style="color:#374151;font-size:15px;line-height:1.6;">
        Once deleted, all your meal plans, preferences, and account data will be permanently removed.
      </p>
      <p style="color:#374151;font-size:15px;line-height:1.6;">
        If you'd like to keep your account, cancel the deletion now.
      </p>
      <p style="margin:24px 0;">${button('Cancel Deletion', CANCEL_DELETION_URL)}</p>
    `),
  });
}

export async function sendDeletionFinalWarningEmail(
  to: string,
  name: string,
) {
  return getResend().emails.send({
    from: FROM_EMAIL,
    to,
    subject:
      'Final Warning: Your DailyDish account will be deleted tomorrow',
    html: baseLayout(`
      <h2 style="margin:0 0 16px;color:#991b1b;font-size:20px;">⚠️ Final Warning</h2>
      <p style="color:#374151;font-size:15px;line-height:1.6;">
        Hi ${name}, this is your <strong>final warning</strong>. Your DailyDish account
        will be <strong>permanently deleted tomorrow</strong>.
      </p>
      <p style="color:#374151;font-size:15px;line-height:1.6;">
        After deletion, we will not be able to recover your data, meal plans, or preferences.
      </p>
      <p style="color:#374151;font-size:15px;line-height:1.6;">
        This is your last chance to cancel.
      </p>
      <p style="margin:24px 0;">${button('Cancel Deletion Now', CANCEL_DELETION_URL)}</p>
    `),
  });
}

export async function sendProvisioningFailedEmail(
  to: string,
  name: string,
) {
  return getResend().emails.send({
    from: FROM_EMAIL,
    to,
    subject: "We're setting up your AI Chef — slight delay",
    html: baseLayout(`
      <h2 style="margin:0 0 16px;color:${BRAND_COLOR};font-size:20px;">Just a Moment, ${name}</h2>
      <p style="color:#374151;font-size:15px;line-height:1.6;">
        We're experiencing a slight delay setting up your personal AI Chef.
        Our team is on it and we'll have everything ready for you shortly.
      </p>
      <p style="color:#374151;font-size:15px;line-height:1.6;">
        We sincerely apologize for the inconvenience. We're automatically retrying,
        but if you'd like to try again manually, you can use the button below.
      </p>
      <p style="margin:24px 0;">${button('Retry Setup', `${DASHBOARD_URL}?retry=true`)}</p>
    `),
  });
}

const BATCH_CHUNK_SIZE = 100;

export async function sendBatchEmails(
  emails: Array<{ to: string; subject: string; html: string }>,
) {
  const results = [];

  for (let i = 0; i < emails.length; i += BATCH_CHUNK_SIZE) {
    const chunk = emails.slice(i, i + BATCH_CHUNK_SIZE);
    const batch = chunk.map((email) => ({
      from: FROM_EMAIL,
      to: email.to,
      subject: email.subject,
      html: email.html,
    }));

    const result = await getResend().batch.send(batch);
    results.push(result);
  }

  return results;
}
