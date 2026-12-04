import { EGS, EGSUnitInfo } from "../zatca/egs";
import {
    ZATCASimplifiedInvoiceLineItem,
    ZATCAPaymentMethods,
} from "../zatca/templates/simplified_tax_invoice_template";
import { ZATCATaxInvoice } from "../zatca/ZATCASimplifiedTaxInvoice";

const INITIAL_PIH = "NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==";

const line_item: ZATCASimplifiedInvoiceLineItem = {
    id: "1",
    name: "TEST ITEM",
    quantity: 2,
    tax_exclusive_price: 50,
    VAT_percent: 0.15,
    discounts: [{ amount: 5, reason: "Promo discount" }],
};

const egsunit: EGSUnitInfo = {
    uuid: "6f4d20e0-6bfe-4a80-9389-7dabe6620f12",
    custom_id: "EGS1-886431145",
    model: "IOS",
    CRN_number: "1010010000",
    VAT_name: "Maximum Speed Tech Supply LTD",
    VAT_number: "399999999900003",
    location: {
        city: "Riyadh",
        city_subdivision: "West",
        street: "King Fahd st",
        plot_identification: "1234",
        building: "1234",
        postal_zone: "12222",
    },
    branch_name: "Main Branch",
    branch_industry: "Retail",
    invoice_type: "1100",
};

const main = async () => {
    try {
        const egs = new EGS(egsunit);

        console.log("1. Generating secp256k1 keys & CSR...");
        await egs.generateNewKeysAndCSR(false, "MyPOS");
        console.log("   CSR generated successfully.");

        console.log("2. Requesting Compliance Certificate (CCSID) from ZATCA Sandbox...");
        const compliance_request_id = await egs.issueComplianceCertificate("123345");
        console.log("   Compliance Request ID:", compliance_request_id);

        // Simplified (B2C) Invoice Compliance
        const simplifiedInvoice = new ZATCATaxInvoice({
            props: {
                egs_info: egs.get(),
                invoice_category: "simplified",
                invoice_counter_number: 1,
                invoice_serial_number: "SME00001",
                issue_date: "2026-12-04",
                issue_time: "10:15:00",
                payment_method: ZATCAPaymentMethods.CASH,
                previous_invoice_hash: INITIAL_PIH,
                line_items: [line_item, { ...line_item, id: "2", name: "SECOND ITEM" }],
            },
        });

        const signedSimplified = egs.signInvoice(simplifiedInvoice, false);
        console.log("3. Checking Simplified Invoice Compliance (UUID:", simplifiedInvoice.getUUID(), ")...");
        const compSimpRes = await egs.checkInvoiceCompliance(
            signedSimplified.signed_invoice_string,
            signedSimplified.invoice_hash,
            simplifiedInvoice.getUUID()
        );
        console.log("   Simplified Compliance Result:", compSimpRes.reportingStatus, "| Validation:", compSimpRes.validationResults?.status);

        // Standard (B2B) Invoice Compliance
        const standardInvoice = new ZATCATaxInvoice({
            props: {
                egs_info: egs.get(),
                invoice_category: "standard",
                invoice_counter_number: 2,
                invoice_serial_number: "SME00002",
                issue_date: "2026-12-04",
                issue_time: "10:16:00",
                supply_date: "2026-12-04",
                payment_method: ZATCAPaymentMethods.BANK_CARD,
                previous_invoice_hash: signedSimplified.invoice_hash,
                customer: {
                    VAT_name: "Buyer Company LLC",
                    VAT_number: "399999999800003",
                    CRN_number: "1010010001",
                    street: "Prince Sultan Rd",
                    building: "1111",
                    plot_identification: "2222",
                    city_subdivision: "Al-Murooj",
                    city: "Riyadh",
                    postal_zone: "12222",
                    country: "SA",
                },
                line_items: [line_item],
            },
        });

        const signedStandard = egs.signInvoice(standardInvoice, false);
        console.log("4. Checking Standard (B2B) Invoice Compliance (UUID:", standardInvoice.getUUID(), ")...");
        const compStdRes = await egs.checkInvoiceCompliance(
            signedStandard.signed_invoice_string,
            signedStandard.invoice_hash,
            standardInvoice.getUUID()
        );
        console.log("   Standard Compliance Result:", compStdRes.clearanceStatus, "| Validation:", compStdRes.validationResults?.status);

        console.log("5. Requesting Production Certificate (PCSID)...");
        const production_request_id = await egs.issueProductionCertificate(compliance_request_id);
        console.log("   Production Request ID:", production_request_id);

        // Sign & Report Simplified Invoice with Production CSID
        const prodSimplifiedSign = egs.signInvoice(simplifiedInvoice, true);
        console.log("6. Reporting Simplified Invoice to ZATCA Sandbox...");
        const reportRes = await egs.reportInvoice(
            prodSimplifiedSign.signed_invoice_string,
            prodSimplifiedSign.invoice_hash,
            simplifiedInvoice.getUUID()
        );
        console.log("   Reporting Status:", reportRes.reportingStatus, "| Validation:", reportRes.validationResults?.status);

        // Sign & Clear Standard Invoice with Production CSID
        const prodStandardSign = egs.signInvoice(standardInvoice, true);
        console.log("7. Clearing Standard (B2B) Invoice on ZATCA Sandbox...");
        const clearRes = await egs.clearInvoice(
            prodStandardSign.signed_invoice_string,
            prodStandardSign.invoice_hash,
            standardInvoice.getUUID()
        );
        console.log("   Clearance Status:", clearRes.clearanceStatus, "| Validation:", clearRes.validationResults?.status);
    } catch (error: any) {
        console.error("ERROR:", error.message ?? error);
        if (error.zatcaResponse) {
            console.error("ZATCA Details:", JSON.stringify(error.zatcaResponse, null, 2));
        }
        process.exit(1);
    }
};

main();
