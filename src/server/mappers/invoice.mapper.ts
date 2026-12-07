import { EGSUnitInfo } from "../../zatca/egs";
import {
    ZATCACustomerInfo,
    ZATCAInvoiceTypes,
    ZATCAPaymentMethods,
    ZATCASimplifiedInvoiceLineItem,
    ZATCASimplifiedInvoiceProps,
} from "../../zatca/ZATCASimplifiedTaxInvoice";
import { CreateInvoiceInput } from "../validators/invoice.schema";

const PAYMENT_METHOD_MAP: Record<CreateInvoiceInput["paymentMethod"], ZATCAPaymentMethods> = {
    cash: ZATCAPaymentMethods.CASH,
    credit: ZATCAPaymentMethods.CREDIT,
    bank_account: ZATCAPaymentMethods.BANK_ACCOUNT,
    bank_card: ZATCAPaymentMethods.BANK_CARD,
};

export const mapCreateInvoiceToZatcaProps = (params: {
    input: CreateInvoiceInput;
    egsUnitInfo: EGSUnitInfo;
    invoiceUuid: string;
    icv: number;
    previousInvoiceHash: string;
}): ZATCASimplifiedInvoiceProps => {
    const { input, egsUnitInfo, invoiceUuid, icv, previousInvoiceHash } = params;
    const paymentMethod = PAYMENT_METHOD_MAP[input.paymentMethod];

    const customer: ZATCACustomerInfo | undefined = input.buyer
        ? {
              VAT_name: input.buyer.name,
              VAT_number: input.buyer.vatNumber ?? undefined,
              CRN_number: input.buyer.crnNumber ?? undefined,
              scheme_id: input.buyer.schemeId,
              street: input.buyer.street,
              building: input.buyer.building,
              plot_identification: input.buyer.plotIdentification ?? undefined,
              city_subdivision: input.buyer.citySubdivision,
              city: input.buyer.city,
              postal_zone: input.buyer.postalZone,
              country: input.buyer.country,
          }
        : undefined;

    const lineItems: ZATCASimplifiedInvoiceLineItem[] = input.lineItems.map((item) => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        tax_exclusive_price: item.unitPrice,
        VAT_percent: Number((item.vatPercent / 100).toFixed(6)),
        discounts:
            item.discounts.length > 0
                ? item.discounts.map((d) => ({
                      amount: d.amount,
                      reason: d.reason,
                  }))
                : undefined,
    }));

    const cancelation =
        (input.documentType === "credit_note" || input.documentType === "debit_note") &&
        input.reference
            ? {
                  canceled_invoice_number: input.reference.originalInvoiceNumber,
                  payment_method: paymentMethod,
                  cancelation_type:
                      input.documentType === "credit_note"
                          ? ZATCAInvoiceTypes.CREDIT_NOTE
                          : ZATCAInvoiceTypes.DEBIT_NOTE,
                  reason: input.reference.reason,
              }
            : undefined;

    return {
        egs_info: egsUnitInfo,
        invoice_category: input.invoiceType,
        invoice_uuid: invoiceUuid,
        invoice_counter_number: icv,
        invoice_serial_number: input.invoiceNumber,
        issue_date: input.issueDate,
        issue_time: input.issueTime,
        supply_date: input.supplyDate ?? undefined,
        payment_method: paymentMethod,
        customer,
        previous_invoice_hash: previousInvoiceHash,
        line_items: lineItems,
        cancelation,
    };
};

export const extractQrFromXml = (xml: string): string | null => {
    const match = xml.match(
        /<cac:AdditionalDocumentReference>[\s\S]*?<cbc:ID>\s*QR\s*<\/cbc:ID>[\s\S]*?<cbc:EmbeddedDocumentBinaryObject[^>]*>([^<]+)<\/cbc:EmbeddedDocumentBinaryObject>/
    );
    return match?.[1]?.trim() || null;
};
