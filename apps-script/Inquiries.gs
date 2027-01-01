// Turns website quote-request emails into Lead / Inquiry cards.
// Power Automate saves one text file per email to Drive: the first line lists the photo
// file names, the rest is the email. Each file becomes a row in the "Inquiries" tab.
// Run setupInquiryImport once from the editor.

var INQUIRY_TAB = 'Inquiries';
var INQUIRY_PREFIX = 'shd-inquiry_';
var UNREADABLE = 'name or email not found';

function setupInquiryImport() {
  var sheet = getSheet(INQUIRY_TAB);
  if (!sheet) {
    sheet = SS.insertSheet(INQUIRY_TAB);
    sheet.appendRow(['Received', 'Subject', 'Body', 'Status', 'Photos']);
  }
  var exists = ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'importInquiries';
  });
  if (!exists) ScriptApp.newTrigger('importInquiries').timeBased().everyMinutes(5).create();
}

function importInquiries() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return; // a previous run is still going
  try {
    var sheet = getSheet(INQUIRY_TAB);
    collectInquiryFiles(sheet);
    var rows = sheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      var unread = rows[i][3] === 'Needs review: ' + UNREADABLE; // nothing was written, so retry
      if ((rows[i][3] && !unread) || !rows[i][2]) continue; // already handled, or empty
      var status;
      try {
        status = importInquiry(String(rows[i][2]), String(rows[i][4] || ''));
      } catch (e) {
        status = 'Needs review: ' + e.message;
      }
      sheet.getRange(i + 1, 4).setValue(status);
    }
  } finally {
    lock.releaseLock();
  }
}

// Only files this account owns, so nobody can add a card by sharing a file with you.
function collectInquiryFiles(sheet) {
  var files = DriveApp.searchFiles(
    "title contains '" + INQUIRY_PREFIX + "' and 'me' in owners and trashed = false");
  while (files.hasNext()) {
    var file = files.next();
    if (file.getName().indexOf(INQUIRY_PREFIX) !== 0) continue;
    var text = file.getBlob().getDataAsString('UTF-8').replace(/^\uFEFF/, '');
    var split = text.indexOf('\n');
    var photos = text.slice(0, split).trim();
    var body = text.slice(split + 1);
    sheet.appendRow([file.getDateCreated(), file.getName(), asText(body), '', photos]);
    file.setTrashed(true); // the text is now in the sheet
  }
}

function importInquiry(body, photoList) {
  var inquiry = parseInquiry(body);
  var name = (inquiry.firstName + ' ' + inquiry.lastName).trim();
  if (!name || !inquiry.email) throw new Error(UNREADABLE);

  if (inquiry.reference) {
    var duplicate = getProjects().some(function (p) {
      return String(p.notes).indexOf(inquiry.reference) !== -1;
    });
    if (duplicate) return 'Skipped: already on the board';
  }

  var notes = ['From website form'];
  if (inquiry.requestType) notes.push('Request type: ' + inquiry.requestType);
  if (inquiry.heardAbout) notes.push('Heard about us: ' + inquiry.heardAbout);
  if (inquiry.photos) notes.push(inquiry.photos + ' photo(s) sent with the request');
  if (inquiry.reference) notes.push('Reference: ' + inquiry.reference);

  var title = inquiry.description.replace(/\s+/g, ' ').slice(0, 60) || 'Website inquiry';

  var project = createProject({
    stage: 'Lead / Inquiry',
    customerName: asText(name),
    projectTitle: asText(title),
    phone: asText(inquiry.phone),
    email: asText(inquiry.email),
    description: asText(inquiry.description),
    notes: notes.join('\n'),
    dateReceived: inquiry.date
  });
  var names = photoList.split('|').filter(function (n) { return n; });
  var missed = attachPhotos(project, names);
  var status = 'Added: ' + project.projectId;
  if (missed.length) status += ' (check photos: ' + missed.join(', ') + ')';
  else if (inquiry.photos > names.length) status += ' (check photos: some were not received)';
  return status;
}

// Power Automate saves each attachment to Drive and lists the file names, separated by |.
// Move them into the client's folder and add the images to the card.
// Returns the names that could not be added, so one bad file never loses the card.
function attachPhotos(project, names) {
  if (!names.length) return [];
  var missed = [];
  var parent = DriveApp.getFolderById(getConfig('driveFolderId'));
  var folder = findProjectFolder(parent, project.projectId) || parent.createFolder(
    projectFolderName(project.projectId, project.customerName, project.projectTitle));

  names.forEach(function (name) {
    try {
      var files = DriveApp.getFilesByName(name);
      if (!files.hasNext()) throw new Error('not found in Drive');
      var file = files.next();
      var cleanName = name.replace(/^[0-9a-f\-]{36}_/i, ''); // drop the unique prefix
      file.setName(cleanName);
      file.moveTo(folder);
      if (!/^image\//.test(file.getMimeType())) throw new Error('not an image, saved to the folder only');
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      var id = file.getId();
      getSheet('Images').appendRow([makeUuid('img'), project.projectId, asText(cleanName),
        'https://drive.google.com/file/d/' + id + '/view', id, new Date().toISOString()]);
    } catch (e) {
      Logger.log(name + ': ' + e.message);
      missed.push(name.replace(/^[0-9a-f\-]{36}_/i, ''));
    }
  });
  return missed;
}

// The form is public, so stop typed text from being read as a spreadsheet formula.
function asText(value) {
  return /^[=+\-@]/.test(value) ? "'" + value : value;
}

function parseInquiry(body) {
  var text = body.replace(/\r/g, '').replace(/\u00a0/g, ' ');

  // The email's table can arrive with labels and values run together ("First nameCharlieLast
  // name..."), so find the labels in form order wherever they are.
  var labels = ['Request type', 'First name', 'Last name', 'Email', 'Phone',
                'Project description', 'How they heard about us'];
  var found = [];
  var from = 0;
  labels.forEach(function (label) {
    var pattern = new RegExp(label.replace(/ /g, '\\s*'), 'g');
    pattern.lastIndex = from;
    var match = pattern.exec(text);
    if (!match) return; // Phone is not always there
    from = pattern.lastIndex;
    found.push({ label: label, start: match.index, end: from });
  });

  var ending = /\d+ photo\(s\)|Reply to this email|Sign up/g;
  ending.lastIndex = from;
  var last = ending.exec(text);

  function field(label) {
    for (var i = 0; i < found.length; i++) {
      if (found[i].label !== label) continue;
      var stop = found[i + 1] ? found[i + 1].start : last ? last.index : text.length;
      return text.slice(found[i].end, stop)
        .replace(/^[\s:|]+|[\s|]+$/g, '')
        .replace(/([^\n])\n(?!\n)/g, '$1 '); // undo line wrapping, keep blank lines
    }
    return '';
  }

  function firstLine(label) {
    return field(label).split('\n')[0].trim();
  }

  var date = /Submitted\s+(\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(text);
  var photos = /(\d+) photo\(s\)/i.exec(text);
  var reference = /Reference:\s*([0-9a-f\-]{36})/i.exec(text);
  var pad = function (n) { return ('0' + n).slice(-2); };

  return {
    requestType: firstLine('Request type'),
    firstName:   firstLine('First name'),
    lastName:    firstLine('Last name'),
    email:       firstLine('Email').split(/[\s<]/)[0],
    phone:       firstLine('Phone'),
    description: field('Project description'),
    heardAbout:  firstLine('How they heard about us'),
    date:        date ? date[3] + '-' + pad(date[1]) + '-' + pad(date[2]) : '',
    photos:      photos ? Number(photos[1]) : 0,
    reference:   reference ? reference[1] : ''
  };
}
