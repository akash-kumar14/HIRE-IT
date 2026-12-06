const NOTIFICATION_LABELS = {
  offer_received: "You received a new offer",
  offer_accepted: "Your offer was accepted",
  booking_confirmed: "A booking was confirmed",
  message_received: "You received a new message",
  completion_required: "Task completion needs confirmation",
  task_completed: "Task completed",
  dispute_opened: "A dispute was opened",
  admin_action_required: "Admin action required",
  verification_update: "Verification status updated",
  system: "New notification",
};

function notificationUrl(appUrl) {
  if (!appUrl) {
    return null;
  }

  try {
    return new URL("/notifications", appUrl).toString();
  } catch {
    return null;
  }
}

export function buildNotificationEmail({
  type,
  title,
  body,
  appUrl = process.env.APP_URL,
} = {}) {
  const subject = title || NOTIFICATION_LABELS[type] || "New notification";
  const lines = [];

  if (body) {
    lines.push(body);
  } else {
    lines.push("You have a new notification on Hire It.");
  }

  const url = notificationUrl(appUrl);

  if (url) {
    lines.push("", `View notifications: ${url}`);
  }

  return {
    template: type || "notification",
    subject,
    text: lines.join("\n"),
  };
}
