import { XMLDocument } from "../parser";
import { generateSignedXMLString } from "./signing";
import defaultSimplifiedTaxInvoice, {
    ZATCASimplifiedInvoiceLineItem,
    ZATCASimplifiedInvoiceProps,
    ZATCAInvoiceTypes,
    ZATCAPaymentMethods,
    ZATCAInvoiceCategory,
    ZATCACustomerInfo,
} from "./templates/simplified_tax_invoice_template";

declare global {
    interface Number {
        toFixedNoRounding: (n: number) => string;
    }
}

Number.prototype.toFixedNoRounding = function (n: number) {
    const reg = new RegExp("^-?\\d+(?:\\.\\d{0," + n + "})?", "g");
    const m = this.toString().match(reg);
    if (m?.length) {
        const a = m[0];
        const dot = a.indexOf(".");
        if (dot === -1) {
            return a + "." + "0".repeat(n);
        }
        const b = n - (a.length - dot) + 1;
        return b > 0 ? a + "0".repeat(b) : a;
    }
    return "0.00";
};

export {
    ZATCASimplifiedInvoiceLineItem,
    ZATCASimplifiedInvoiceProps,
    ZATCAInvoiceTypes,
    ZATCAPaymentMethods,
    ZATCAInvoiceCategory,
    ZATCACustomerInfo,
};

export class ZATCASimplifiedTaxInvoice {
    private invoice_xml: XMLDocument;

    constructor({ invoice_xml_str, props }: { invoice_xml_str?: string; props?: ZATCASimplifiedInvoiceProps }) {
        if (invoice_xml_str) {
            this.invoice_xml = new XMLDocument(invoice_xml_str);
            if (!this.invoice_xml) throw new Error("Error parsing invoice XML string.");
        } else {
            if (!props) throw new Error("Unable to create new XML invoice.");
            this.invoice_xml = new XMLDocument(defaultSimplifiedTaxInvoice(props));
            this.parseLineItems(props.line_items ?? [], props);
        }
    }

    private constructLineItemTotals = (line_item: ZATCASimplifiedInvoiceLineItem) => {
        let line_item_total_discounts = 0;
        let line_item_total_taxes = 0;

        const cacAllowanceCharges: any[] = [];
        const cacClassifiedTaxCategories: any[] = [];
        let cacTaxTotal = {};

        const VAT = {
            "cbc:ID": line_item.VAT_percent ? "S" : "O",
            "cbc:Percent": line_item.VAT_percent ? (line_item.VAT_percent * 100).toFixedNoRounding(2) : undefined,
            "cac:TaxScheme": {
                "cbc:ID": "VAT",
            },
        };
        cacClassifiedTaxCategories.push(VAT);

        line_item.discounts?.map((discount) => {
            line_item_total_discounts += discount.amount;
            cacAllowanceCharges.push({
                "cbc:ChargeIndicator": "false",
                "cbc:AllowanceChargeReason": discount.reason,
                "cbc:Amount": {
                    "@_currencyID": "SAR",
                    "#text": discount.amount.toFixedNoRounding(2),
                },
            });
        });

        let line_item_subtotal = line_item.tax_exclusive_price * line_item.quantity - line_item_total_discounts;
        line_item_subtotal = parseFloat(line_item_subtotal.toFixedNoRounding(2));

        line_item_total_taxes =
            parseFloat(line_item_total_taxes.toFixedNoRounding(2)) +
            parseFloat((line_item_subtotal * line_item.VAT_percent).toFixedNoRounding(2));
        line_item_total_taxes = parseFloat(line_item_total_taxes.toFixedNoRounding(2));

        line_item.other_taxes?.map((tax) => {
            line_item_total_taxes =
                parseFloat(line_item_total_taxes.toFixedNoRounding(2)) +
                parseFloat((tax.percent_amount * line_item_subtotal).toFixedNoRounding(2));
            line_item_total_taxes = parseFloat(line_item_total_taxes.toFixedNoRounding(2));
            cacClassifiedTaxCategories.push({
                "cbc:ID": "S",
                "cbc:Percent": (tax.percent_amount * 100).toFixedNoRounding(2),
                "cac:TaxScheme": {
                    "cbc:ID": "VAT",
                },
            });
        });

        cacTaxTotal = {
            "cbc:TaxAmount": {
                "@_currencyID": "SAR",
                "#text": line_item_total_taxes.toFixedNoRounding(2),
            },
            "cbc:RoundingAmount": {
                "@_currencyID": "SAR",
                "#text": (
                    parseFloat(line_item_subtotal.toFixedNoRounding(2)) +
                    parseFloat(line_item_total_taxes.toFixedNoRounding(2))
                ).toFixed(2),
            },
        };

        return {
            cacAllowanceCharges,
            cacClassifiedTaxCategories,
            cacTaxTotal,
            line_item_total_tax_exclusive: line_item_subtotal,
            line_item_total_taxes,
            line_item_total_discounts,
        };
    };

    private constructLineItem = (line_item: ZATCASimplifiedInvoiceLineItem) => {
        const {
            cacAllowanceCharges,
            cacClassifiedTaxCategories,
            cacTaxTotal,
            line_item_total_tax_exclusive,
            line_item_total_taxes,
            line_item_total_discounts,
        } = this.constructLineItemTotals(line_item);

        return {
            line_item_xml: {
                "cbc:ID": line_item.id,
                "cbc:InvoicedQuantity": {
                    "@_unitCode": "PCE",
                    "#text": line_item.quantity,
                },
                "cbc:LineExtensionAmount": {
                    "@_currencyID": "SAR",
                    "#text": line_item_total_tax_exclusive.toFixedNoRounding(2),
                },
                "cac:TaxTotal": cacTaxTotal,
                "cac:Item": {
                    "cbc:Name": line_item.name,
                    "cac:ClassifiedTaxCategory": cacClassifiedTaxCategories,
                },
                "cac:Price": {
                    "cbc:PriceAmount": {
                        "@_currencyID": "SAR",
                        "#text": line_item.tax_exclusive_price,
                    },
                    "cac:AllowanceCharge": cacAllowanceCharges,
                },
            },
            line_item_totals: {
                taxes_total: line_item_total_taxes,
                discounts_total: line_item_total_discounts,
                subtotal: line_item_total_tax_exclusive,
            },
        };
    };

    private constructLegalMonetaryTotal = (tax_exclusive_subtotal: number, taxes_total: number) => {
        const inclusive = parseFloat((tax_exclusive_subtotal + taxes_total).toFixed(2)).toFixedNoRounding(2);
        return {
            "cbc:LineExtensionAmount": {
                "@_currencyID": "SAR",
                "#text": tax_exclusive_subtotal.toFixedNoRounding(2),
            },
            "cbc:TaxExclusiveAmount": {
                "@_currencyID": "SAR",
                "#text": tax_exclusive_subtotal.toFixedNoRounding(2),
            },
            "cbc:TaxInclusiveAmount": {
                "@_currencyID": "SAR",
                "#text": inclusive,
            },
            "cbc:AllowanceTotalAmount": {
                "@_currencyID": "SAR",
                "#text": "0.00",
            },
            "cbc:PrepaidAmount": {
                "@_currencyID": "SAR",
                "#text": "0.00",
            },
            "cbc:PayableAmount": {
                "@_currencyID": "SAR",
                "#text": inclusive,
            },
        };
    };

    /**
     * Groups TaxSubtotal entries by (categoryId, percent) as required by ZATCA rule BR-S-01.
     */
    private constructTaxTotal = (line_items: ZATCASimplifiedInvoiceLineItem[]) => {
        const grouped = new Map<
            string,
            { taxable_amount: number; tax_amount: number; tax_percent: number; category_id: string }
        >();

        const accumulateSubtotal = (taxable_amount: number, tax_amount: number, tax_percent: number) => {
            const category_id = tax_percent ? "S" : "O";
            const key = `${category_id}:${(tax_percent * 100).toFixedNoRounding(2)}`;
            const existing = grouped.get(key);
            if (existing) {
                existing.taxable_amount += taxable_amount;
                existing.tax_amount += parseFloat(tax_amount.toFixedNoRounding(2));
            } else {
                grouped.set(key, {
                    taxable_amount,
                    tax_amount: parseFloat(tax_amount.toFixedNoRounding(2)),
                    tax_percent,
                    category_id,
                });
            }
        };

        let taxes_total = 0;
        line_items.forEach((line_item) => {
            const total_line_item_discount = line_item.discounts?.reduce((p, c) => p + c.amount, 0) ?? 0;
            const taxable_amount = line_item.tax_exclusive_price * line_item.quantity - total_line_item_discount;

            let tax_amount = line_item.VAT_percent * taxable_amount;
            accumulateSubtotal(taxable_amount, tax_amount, line_item.VAT_percent);
            taxes_total += parseFloat(tax_amount.toFixedNoRounding(2));

            line_item.other_taxes?.forEach((tax) => {
                tax_amount = tax.percent_amount * taxable_amount;
                accumulateSubtotal(taxable_amount, tax_amount, tax.percent_amount);
                taxes_total += parseFloat(tax_amount.toFixedNoRounding(2));
            });
        });

        taxes_total = parseFloat(taxes_total.toFixed(2));

        const cacTaxSubtotal: any[] = [];
        grouped.forEach((entry) => {
            const taxCategory: any = {
                "cbc:ID": {
                    "@_schemeAgencyID": 6,
                    "@_schemeID": "UN/ECE 5305",
                    "#text": entry.category_id,
                },
                "cbc:Percent": (entry.tax_percent * 100).toFixedNoRounding(2),
                "cac:TaxScheme": {
                    "cbc:ID": {
                        "@_schemeAgencyID": "6",
                        "@_schemeID": "UN/ECE 5153",
                        "#text": "VAT",
                    },
                },
            };
            if (!entry.tax_percent) {
                taxCategory["cbc:TaxExemptionReasonCode"] = "VATEX-SA-OOS";
                taxCategory["cbc:TaxExemptionReason"] = "Not subject to VAT";
            }

            cacTaxSubtotal.push({
                "cbc:TaxableAmount": {
                    "@_currencyID": "SAR",
                    "#text": entry.taxable_amount.toFixedNoRounding(2),
                },
                "cbc:TaxAmount": {
                    "@_currencyID": "SAR",
                    "#text": entry.tax_amount.toFixedNoRounding(2),
                },
                "cac:TaxCategory": taxCategory,
            });
        });

        return [
            {
                "cbc:TaxAmount": {
                    "@_currencyID": "SAR",
                    "#text": taxes_total.toFixedNoRounding(2),
                },
                "cac:TaxSubtotal": cacTaxSubtotal,
            },
            {
                "cbc:TaxAmount": {
                    "@_currencyID": "SAR",
                    "#text": taxes_total.toFixedNoRounding(2),
                },
            },
        ];
    };

    private parseLineItems(line_items: ZATCASimplifiedInvoiceLineItem[], props: ZATCASimplifiedInvoiceProps) {
        let total_taxes = 0;
        let total_subtotal = 0;

        const invoice_line_items: any[] = [];
        line_items.forEach((line_item) => {
            const { line_item_xml, line_item_totals } = this.constructLineItem(line_item);

            total_taxes += parseFloat(line_item_totals.taxes_total.toFixedNoRounding(2));
            total_subtotal += parseFloat(line_item_totals.subtotal.toFixedNoRounding(2));

            invoice_line_items.push(line_item_xml);
        });

        total_taxes = parseFloat(total_taxes.toFixed(2));
        total_subtotal = parseFloat(total_subtotal.toFixed(2));

        if (props.cancelation) {
            this.invoice_xml.set("Invoice/cac:PaymentMeans", false, {
                "cbc:PaymentMeansCode": props.cancelation.payment_method,
                "cbc:InstructionNote": props.cancelation.reason ?? "No note Specified",
            });
        } else if (props.payment_method) {
            this.invoice_xml.set("Invoice/cac:PaymentMeans", false, {
                "cbc:PaymentMeansCode": props.payment_method,
            });
        }

        this.invoice_xml.set("Invoice/cac:TaxTotal", false, this.constructTaxTotal(line_items));

        this.invoice_xml.set(
            "Invoice/cac:LegalMonetaryTotal",
            true,
            this.constructLegalMonetaryTotal(total_subtotal, total_taxes)
        );

        invoice_line_items.forEach((line_item) => {
            this.invoice_xml.set("Invoice/cac:InvoiceLine", false, line_item);
        });
    }

    getUUID(): string {
        const uuidNode = this.invoice_xml.get("Invoice/cbc:UUID")?.[0];
        return typeof uuidNode === "string" ? uuidNode : String(uuidNode ?? "");
    }

    getXML(): XMLDocument {
        return this.invoice_xml;
    }

    sign(certificate_string: string, private_key_string: string) {
        return generateSignedXMLString({
            invoice_xml: this.invoice_xml,
            certificate_string: certificate_string,
            private_key_string: private_key_string,
        });
    }
}

export { ZATCASimplifiedTaxInvoice as ZATCATaxInvoice };
