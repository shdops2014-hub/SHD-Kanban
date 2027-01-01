# Website quote requests → Lead / Inquiry cards

## Part 1: Apps Script (about 5 minutes)

1. Open the project spreadsheet, then **Extensions → Apps Script**.
2. Next to **Files**, click **+ → Script** and name it `Inquiries`.
3. Delete what's in it, paste all of `Inquiries.gs`, and save.
4. In the function dropdown, choose `setupInquiryImport` and click **Run**. Approve the permissions prompt.

This adds an `Inquiries` tab to the spreadsheet and checks it every 5 minutes. No new deployment is needed.

## Part 2: Power Automate (about 15 minutes)

Go to https://make.powerautomate.com and sign in with the Microsoft account that receives the emails.

**Create → Automated cloud flow.** Add these steps in order.

1. **Trigger:** Office 365 Outlook, *When a new email arrives (V3)*.
   For a shared inbox, use *When a new email arrives in a shared mailbox (V2)* instead.
   - From: `quotes@sarahshomedesign.com`
   - Subject Filter: `request from` (subjects differ by request type, such as
     "New quote request from" and "New consultation request from")
   - Include Attachments: **Yes**
   - Only with Attachments: **No**
2. **Initialize variable**: Name `PhotoNames`, Type **String**, Value empty.
3. **Apply to each**, over **Attachments** from the trigger. Inside it:
   - **Compose** (keep the name `Compose`). In the expression box, enter:
     `concat(guid(), '_', items('Apply_to_each')?['name'])`
   - **Google Drive → Create file.** Sign in with the Google account that owns the spreadsheet.
     - Folder Path: `/` (the script moves each file into the client's folder)
     - File Name: the **Outputs** of Compose
     - File Content: **Attachments Content**
   - **Append to string variable**: `PhotoNames`, Value: the **Outputs** of Compose followed by `|`
4. After the loop: **Content Conversion → Html to text**, Content: **Body** from the trigger.
5. **Google Drive → Create file**, same Google account. This hands the request to the script.
   (The Google Sheets step was dropped because it kept failing with "Too many requests".)
   - Folder Path: `/`
   - File Name (expression): `concat('shd-inquiry_', guid(), '.txt')`
   - File Content (expression):
     `concat(variables('PhotoNames'), decodeUriComponent('%0A'), body('Html_to_text'))`

Save the flow. The script reads each file into the `Inquiries` tab, then moves it to the Drive trash.

## Part 3: Test

1. Submit a test request on the website with one photo.
2. Within about 10 minutes, check the board for a new **Lead / Inquiry** card with the photo.
3. If there's no card:
   - No new row in the `Inquiries` tab: open the flow's **run history** in Power Automate.
   - A `shd-inquiry_...txt` file sitting in Drive: the script in Apps Script is out of date.
   - A row with an empty Status: the script hasn't run yet. Run `importInquiries` by hand.
   - A Status starting `Needs review`: copy that message and the Body cell.
