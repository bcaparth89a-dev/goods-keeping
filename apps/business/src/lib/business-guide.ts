type Guide=[purpose:string,inputs:string,steps:string,impact:string,check:string];
export const guides:Record<string,Guide>={
 "/dashboard":["Review the business and find records that need attention.","Choose the period for the figures you want to review.","Apply the dates, select a chart or total, and open its underlying records.","The dashboard reads recorded transactions.","Check the reporting period before comparing totals."],
 "/sales":["Record goods sold and prepare a sales invoice.","Choose the customer, item, stock lot, rate basis and quantity or weight.","Add each line, review the invoice total, and save.","A completed sale reduces allocated stock. A receipt records payment separately.","Check the lot and whether the rate applies to quantity or weight."],
 "/purchases":["Record goods bought from suppliers.","Choose the supplier, item, quantity or weight and purchase rate.","Add the lines, check the cost and selling rate, then save.","A completed purchase adds stock at its recorded cost.","Keep the purchase rate and planned selling rate distinct."],
 "/goods":["Create or update the goods available in entry forms.","Enter the goods name and choose the applicable unit.","Search first, then add or update the goods record.","Saving adds a master record. Stock is recorded through transactions.","Check for an existing spelling before adding another record."],
 "/contacts":["Keep the party records used in entries and ledgers.","Enter a name and select the contact type. Describe the type when choosing Other.","Search by name or mobile first, then save the contact.","The contact becomes available in the relevant workflows.","Classify a party that buys and supplies goods as Both."],
 "/inventory":["Check stock on hand and its recorded lot cost.","Search by goods, and filter by supplier or stock status if needed.","Open View lots to trace available stock to the purchase.","Viewing inventory does not change balances.","Quantity and weight are separate measures."],
 "/edit-entries":["Find a recorded entry and make an authorized correction.","Use its date, party or invoice number and complete verification if prompted.","Open the correct entry, review the existing record, and use the available edit or reversal action.","Corrections can affect stock or accounts and may retain a previous version.","Check the document number and version before applying changes."],
 "/party-ledger":["Review one party’s activity and balances.","Select a party and the relevant dates.","Open the party, apply dates, and review the statement and source documents.","The ledger reads existing entries and settlements.","A missing opening balance must be investigated before relying on the closing balance."],
 "/balance-items":["Record eligible stock adjustments and inspect wastage.","Choose the goods lot, movement details and quantity or weight.","Confirm the affected lot and review the movement before saving.","Wastage reduces the lot’s remaining stock and can change inventory valuation.","Use the correct lot and unit. A wastage entry is not a sale."],
 "/goods-ledger":["Trace movements and remaining stock for one item.","Choose the item and period.","Open the item, review opening stock, movements and closing stock, then print or export when available.","The ledger displays lot and transaction records.","Read quantities and weights separately."],
 "/carates":["Review crates recorded as given or received on sales.","Choose the party or sale filter that applies.","Open the matching sale and inspect the crate type and counts.","The register uses crate movements linked to the sales lines.","Compare each crate type separately."],
 "/aavak":["Record money received by the business.","Enter the date, account or payment method and amount. Select a party and invoice when settling an invoice.","Review allocations and any required reference, then save the receipt.","The receipt updates money movements and any linked settlement.","Check whether the entry is a receipt or a signed reversal."],
 "/javak":["Record money paid by the business.","Enter the date, account or payment method and amount. Select a party and invoice when settling an invoice.","Review allocations and any required reference, then save the payment.","The payment updates money movements and any linked settlement.","Check whether the entry is a payment or a signed reversal."],
 "/aavak-report":["Review posted receipts.","Choose the dates and relevant filters.","Apply the filters, check the allowance for reversals and open matching vouchers.","Reviewing or exporting the report does not post receipts.","An invoice is not proof that money was received."],
 "/javak-report":["Review posted payments.","Choose the dates and relevant filters.","Apply the filters, review signed entries and open matching vouchers.","Reviewing or exporting the report does not post payments.","Check the account before reconciling to a bank statement."],
 "/reports":["Review financial movements or open an accounting schedule.","Choose the report and dates that match the records you need.","Apply filters, review the basis and notes, then use the available print or export controls.","Reports read the business records.","Check whether totals are period totals or current snapshots."],
 "/reports/final-accounts":["Review statements and accounting supporting schedules.","Select the report, accounting period and any required account.","Apply filters, read the coverage notes, then preview, print, or download the same report.","Exports use the selected records and do not post entries.","Review missing or unreconciled information before using figures as final accounts."],
 "/dashboard/sales":["Review sales totals and the invoice records behind them.","Choose the reporting period and any party or goods filters.","Apply filters, review the totals and open the matching invoices.","Viewing the report does not change sales.","Check the dates and filters before comparing totals."],
 "/dashboard/purchases":["Review purchases and their underlying invoices.","Choose the period and any supplier or goods filters.","Apply filters, review totals and open the source invoices.","Viewing the report does not change stock.","Use the purchase cost rather than selling rate when checking totals."],
 "/goods-flow":["Trace goods from purchase through stock movements.","Choose the goods or lot you want to trace.","Open the source lot and review sales, adjustments and stock remaining.","The view reads stock movements.","Check the original purchase before investigating a difference."],
 "/partners":["Manage accounting partner accounts for this business.","Enter the required identity and credentials for a new account.","Create or update the account, then review its tab permissions.","Account status and permissions determine access.","Share initial credentials securely."],
 "/permissions":["Control which tabs and actions partners can use.","Select the partner whose access should change.","Review the partner and selected permissions before saving.","Saving changes the selected partner’s access.","Confirm the correct partner before granting access."],
 "/setup":["Stage business setup and opening records.","Use the fields and templates shown for the selected setup step.","Review and resolve validation issues before finalizing.","Finalizing applies approved opening data.","Check for existing records before importing opening data."],
 "/backup":["Create backups or review an archive before restoring.","Choose the backup or restore action and verify the target business.","Preview the archive and confirm the intended target before any restore.","Restoring can change the target business data.","Keep a separate backup before restoring an archive."],
 "/activities":["Review recorded actions for the current business.","Choose dates and action or actor filters as needed.","Apply filters and inspect a matching record.","Viewing the activity log does not edit the original record.","Check the actor and timestamp before following up."],
 "/profile":["Manage your account details and password.","Enter your contact details or the required password fields.","Review changes and save the relevant form.","Security changes apply to your account.","Never share your password."],
 "/transfers":["Record transfers between cash and bank accounts.","Choose distinct source and destination accounts, date and amount.","Review both accounts before saving.","The transfer moves the recorded amount between accounts.","Check the direction before saving."],
 "/opening-balance":["Enter authorized opening balances.","Choose the starting date, account and supported balance amount.","Review existing opening data before saving.","Opening entries affect later balances.","Avoid entering an opening balance twice."],
};

export const priorityInstructions:Record<string,{steps:string[];rules:string[];example:string}>={
  "/sales":{
    steps:[
      "Open Sell Product Entry and choose the customer. Check the invoice date and choose the goods for each line.",
      "Select an available stock lot when the item requires a lot allocation. Check its unit and available balance before entering the quantity or weight.",
      "Choose the rate basis. Q applies the selling rate to quantity. W applies it to weight. Enter the measure that corresponds to the selected basis.",
      "Review deductions and the invoice total. Save, then open the invoice from the save confirmation or find it in Edit Entries. Use the sales invoice actions to print or download it.",
      "If money was received, open Aavak and allocate the amount received to the customer’s invoice when applicable.",
    ],
    rules:[
      "A completed sale reduces the allocated stock. The sale and the money received are separate records.",
      "For an eligible tracked invoice, open its details through Edit Entries. If your permissions allow it, verify your password and use the available correction or reversal action. Review linked settlements before proceeding.",
    ],
    example:"Example: 5 boxes at ₹400 per box totals ₹2,000 before deductions. For weight pricing, 20 kg at ₹40 per kg totals ₹800 before deductions.",
  },
  "/purchases":{
    steps:[
      "Open Purchase Product Entry. Select the supplier and check the invoice date.",
      "Add the goods and unit for every line. Enter each quantity or weight and choose the corresponding rate basis.",
      "Enter the purchase rate for the cost of this invoice. Check the planned selling rate separately because it is used when selling from the lot.",
      "Review the deductions and total, then save. Open the invoice details to print or find its lot in Inventory under View lots.",
      "When you pay the supplier, record the actual payment in Javak and link it to the purchase invoice when applicable.",
    ],
    rules:[
      "A completed purchase creates or updates tracked stock at recorded purchase cost. The purchase itself does not record cash paid.",
      "For eligible tracked invoices, use the correction or reversal action from the invoice details after verification. Review stock already sold from the lot and follow any restrictions shown.",
    ],
    example:"Example: 10 boxes at a purchase rate of ₹300 cost ₹3,000 before deductions. A planned selling rate of ₹420 does not change the purchase total.",
  },
  "/aavak":{
    steps:[
      "Open Aavak and select the receipt date. Choose the type of receipt and the actual payment mode and account.",
      "For a customer payment, choose the customer and select the invoice it settles. Enter only the amount received for each selected invoice.",
      "Enter the reference when required. Bank transfer, UPI, and cheque receipts require a reference on a new entry.",
      "Review each allocation and the total. Save and check the voucher in the daily register or Aavak Report. Open the customer’s balance to confirm the amount still outstanding.",
    ],
    rules:[
      "A normal receipt uses a positive amount. Use a negative money receipt only for a valid reversal. For invoice allocations, the system checks the recorded settlement and rejects excessive reversals.",
      "Discounts are separate from money received. Keep the actual cash or bank amount distinct from a deduction.",
    ],
    example:"Example: If a customer owes ₹5,000 and pays ₹2,000, allocate ₹2,000 to the invoice. With no other adjustments, the remaining balance is ₹3,000.",
  },
  "/javak":{
    steps:[
      "Open Javak and select the payment date. Choose the type of payment and the actual payment mode and account.",
      "For a supplier payment, choose the supplier and the purchase invoice it settles. Enter only the amount paid to that invoice.",
      "Enter the reference when required. Bank transfer, UPI, and cheque payments require a reference on a new entry.",
      "Review the allocation and total. Save and check the voucher in the daily register or Javak Report. Open the supplier’s balance to confirm what remains payable.",
    ],
    rules:[
      "A normal payment uses a positive amount. Use a negative money payment only for a valid reversal. For invoice allocations, the system checks the recorded settlement and rejects excessive reversals.",
      "Keep supplier discounts and actual money paid separate. Check the invoice and supplier before confirming the voucher.",
    ],
    example:"Example: If you owe a supplier ₹8,000 and pay ₹3,000, allocate ₹3,000 to the purchase invoice. With no other adjustments, the remaining payable is ₹5,000.",
  },
};

export function guideKey(path:string){
  return Object.keys(guides).filter(key=>path===key||path.startsWith(key+"/")).sort((a,b)=>b.length-a.length)[0];
}
