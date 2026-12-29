/**
 * Antique Designs Leads — Google Apps Script (web app)
 *
 * Paste this into the script bound to the "Antique Designs Leads" sheet
 * (Extensions > Apps Script), replace the existing doGet, then
 * Deploy > Manage deployments > Edit > New version > Deploy.
 *
 * Columns are matched by header name, so existing rows are untouched.
 * A new "I am" column is added at the end of row 1 the first time it is needed.
 * The website sends: name, phone, email, role, timestamp, source.
 */
function doGet(e) {
  var p = (e && e.parameter) || {};
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];

  // Make sure the header row exists and has an "I am" column
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  if (headers.join('') === '') {
    headers = ['Timestamp', 'Name', 'Phone', 'Email', 'Source'];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  if (headers.indexOf('I am') === -1) {
    headers.push('I am');
    sheet.getRange(1, headers.length).setValue('I am');
  }

  var values = {
    'Timestamp': p.timestamp || new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
    'Name':      p.name   || '',
    'Phone':     p.phone  || '',
    'Email':     p.email  || '',
    'Source':    p.source || 'Website',
    'I am':      p.role   || ''
  };

  sheet.appendRow(headers.map(function (h) { return values[h] !== undefined ? values[h] : ''; }));

  return ContentService.createTextOutput('OK');
}
