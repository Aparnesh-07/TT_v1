/**
 * Daily Timetable Assistant - Google Apps Script Mailer & Scheduler
 *
 * Setup:
 * 1. Set Project Settings -> Script Properties:
 *    - APP_BASE_URL = https://your-app.vercel.app
 *    - CRON_SECRET  = <same CRON_SECRET configured in Vercel>
 * 2. Ensure appsscript.json has "timeZone": "Asia/Kolkata".
 * 3. Run sendTestEmail() once manually to authorize Gmail MailApp and verify delivery.
 * 4. Run installWeekdayTrigger() once (or add a 7:00 AM - 8:00 AM daily trigger manually).
 */

var TIMEZONE = "Asia/Kolkata";

function getConfig_() {
  var props = PropertiesService.getScriptProperties();
  var baseUrl = (props.getProperty("APP_BASE_URL") || "").trim().replace(/\/+$/, "");
  var secret = (props.getProperty("CRON_SECRET") || "").trim();

  if (!baseUrl || !secret) {
    throw new Error(
      "Missing Script Properties: set APP_BASE_URL and CRON_SECRET in Project Settings."
    );
  }
  if (baseUrl.indexOf("https://") !== 0 && baseUrl.indexOf("http://localhost") !== 0) {
    throw new Error(
      "APP_BASE_URL must start with https:// (an http:// redirect strips the Authorization header)."
    );
  }
  return { baseUrl: baseUrl, secret: secret };
}

function isWeekendInIST_() {
  // 'u' returns ISO day number: 1 (Mon) .. 7 (Sun)
  var isoDay = Number(Utilities.formatDate(new Date(), TIMEZONE, "u"));
  return isoDay === 6 || isoDay === 7;
}

function postBackend_(url, secret, payload) {
  var response = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    headers: {
      Authorization: "Bearer " + secret,
    },
    payload: payload ? JSON.stringify(payload) : "{}",
    muteHttpExceptions: true,
  });

  var code = response.getResponseCode();
  var text = response.getContentText();

  if (code < 200 || code >= 300) {
    throw new Error("Backend HTTP " + code + ": " + text);
  }
  return JSON.parse(text);
}

function reportDeliveryStatus_(cfg, logId, status, errorMessage) {
  try {
    postBackend_(cfg.baseUrl + "/api/email/daily/status", cfg.secret, {
      logId: logId,
      status: status,
      errorMessage: errorMessage || null,
      providerLabel: "apps-script-mailapp",
    });
  } catch (logErr) {
    Logger.log("Failed to report status for logId=" + logId + ": " + logErr);
  }
}

function deliverBatch_(cfg, deliveries) {
  if (!deliveries || deliveries.length === 0) {
    Logger.log("No pending email deliveries returned by backend.");
    return;
  }

  for (var i = 0; i < deliveries.length; i++) {
    var item = deliveries[i];
    try {
      var textBody = item.text || "";
      var htmlBody = item.html || "";
      if (!textBody && !htmlBody) {
        throw new Error("Backend returned an empty email body for " + item.recipient);
      }
      Logger.log(
        "Sending to " +
          item.recipient +
          " | subject=" +
          item.subject +
          " | htmlLen=" +
          htmlBody.length +
          " | textLen=" +
          textBody.length
      );

      MailApp.sendEmail({
        to: item.recipient,
        subject: item.subject,
        body: textBody,
        htmlBody: htmlBody,
      });

      var finalStatus = item.kind === "no_classes" ? "no_classes" : "sent";
      reportDeliveryStatus_(cfg, item.logId, finalStatus, null);
      Logger.log(
        "Sent (" + finalStatus + ") to " + item.recipient + " [logId=" + item.logId + "]"
      );
    } catch (sendErr) {
      var errMsg = sendErr && sendErr.message ? sendErr.message : String(sendErr);
      reportDeliveryStatus_(cfg, item.logId, "failed", errMsg);
      Logger.log("MailApp error for " + item.recipient + ": " + errMsg);
      throw sendErr;
    }
  }
}

/**
 * Automated daily trigger entrypoint (runs every day at 07:00 AM Asia/Kolkata;
 * skips Saturday and Sunday cleanly).
 */
function sendDailyTimetableEmail() {
  if (isWeekendInIST_()) {
    Logger.log("Weekend in Asia/Kolkata — skipping email delivery.");
    return;
  }

  var cfg = getConfig_();
  var data = postBackend_(cfg.baseUrl + "/api/email/daily", cfg.secret, {});

  if (data.skipped && data.skipped.length > 0) {
    Logger.log("Skipped entries: " + JSON.stringify(data.skipped));
  }

  deliverBatch_(cfg, data.deliveries);
}

/**
 * Manual test-email function to verify Gmail MailApp delivery and backend logging
 * for the owner account before enabling the daily 07:00 AM IST trigger.
 */
function sendTestEmail() {
  var cfg = getConfig_();
  var data = postBackend_(cfg.baseUrl + "/api/email/test", cfg.secret, {});
  deliverBatch_(cfg, data.deliveries);
}

/**
 * Manual test-email function that sends a personalized [Test] email to the owner
 * AND every enabled classmate in Shared Recipients (/recipients) at once.
 */
function sendTestEmailToAllRecipients() {
  var cfg = getConfig_();
  var data = postBackend_(
    cfg.baseUrl + "/api/email/test?allRecipients=true",
    cfg.secret,
    {}
  );
  deliverBatch_(cfg, data.deliveries);
}

/**
 * Installs a single 07:00 AM Asia/Kolkata time-driven trigger for sendDailyTimetableEmail.
 * Removes any existing triggers for the same handler to avoid duplicates.
 */
function installWeekdayTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "sendDailyTimetableEmail") {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  ScriptApp.newTrigger("sendDailyTimetableEmail")
    .timeBased()
    .everyDays(1)
    .atHour(7)
    .nearMinute(0)
    .inTimezone(TIMEZONE)
    .create();

  Logger.log(
    "Installed daily 07:00 AM (" + TIMEZONE + ") trigger for sendDailyTimetableEmail."
  );
}
