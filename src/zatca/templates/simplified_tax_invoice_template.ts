import { v4 as uuidv4 } from "uuid";
import { EGSUnitInfo } from "../egs";
import defaultBillingReference from "./invoice_billing_reference_template";

const template = /* XML */`
<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2"><ext:UBLExtensions>SET_UBL_EXTENSIONS_STRING</ext:UBLExtensions>
    
    <cbc:ProfileID>reporting:1.0</cbc:ProfileID>
    <cbc:ID>SET_INVOICE_SERIAL_NUMBER</cbc:ID>
    <cbc:UUID>SET_INVOICE_UUID</cbc:UUID>
    <cbc:IssueDate>SET_ISSUE_DATE</cbc:IssueDate>
    <cbc:IssueTime>SET_ISSUE_TIME</cbc:IssueTime>
    <cbc:InvoiceTypeCode name="SET_INVOICE_SUBTYPE">SET_INVOICE_TYPE</cbc:InvoiceTypeCode>
    <cbc:DocumentCurrencyCode>SAR</cbc:DocumentCurrencyCode>
    <cbc:TaxCurrencyCode>SAR</cbc:TaxCurrencyCode>
    SET_BILLING_REFERENCE
    <cac:AdditionalDocumentReference>
        <cbc:ID>ICV</cbc:ID>
        <cbc:UUID>SET_INVOICE_COUNTER_NUMBER</cbc:UUID>
    </cac:AdditionalDocumentReference>
    <cac:AdditionalDocumentReference>
        <cbc:ID>PIH</cbc:ID>
        <cac:Attachment>
            <cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">SET_PREVIOUS_INVOICE_HASH</cbc:EmbeddedDocumentBinaryObject>
        </cac:Attachment>
    </cac:AdditionalDocumentReference>
    <cac:AdditionalDocumentReference>
        <cbc:ID>QR</cbc:ID>
        <cac:Attachment>
            <cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">SET_QR_CODE_DATA</cbc:EmbeddedDocumentBinaryObject>
        </cac:Attachment>
    </cac:AdditionalDocumentReference>
    <cac:Signature>
        <cbc:ID>urn:oasis:names:specification:ubl:signature:Invoice</cbc:ID>
        <cbc:SignatureMethod>urn:oasis:names:specification:ubl:dsig:enveloped:xades</cbc:SignatureMethod>
    </cac:Signature>
    <cac:AccountingSupplierParty>
    <cac:Party>
      <cac:PartyIdentification>
        <cbc:ID schemeID="CRN">SET_COMMERCIAL_REGISTRATION_NUMBER</cbc:ID>
      </cac:PartyIdentification>
      <cac:PostalAddress>
        <cbc:StreetName>SET_STREET_NAME</cbc:StreetName>
        <cbc:BuildingNumber>SET_BUILDING_NUMBER</cbc:BuildingNumber>
        <cbc:PlotIdentification>SET_PLOT_IDENTIFICATION</cbc:PlotIdentification>
        <cbc:CitySubdivisionName>SET_CITY_SUBDIVISION</cbc:CitySubdivisionName>
        <cbc:CityName>SET_CITY</cbc:CityName>
        <cbc:PostalZone>SET_POSTAL_NUMBER</cbc:PostalZone>
        <cac:Country>
          <cbc:IdentificationCode>SA</cbc:IdentificationCode>
        </cac:Country>
      </cac:PostalAddress>
      <cac:PartyTaxScheme>
        <cbc:CompanyID>SET_VAT_NUMBER</cbc:CompanyID>
        <cac:TaxScheme>
          <cbc:ID>VAT</cbc:ID>
        </cac:TaxScheme>
      </cac:PartyTaxScheme>
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>SET_VAT_NAME</cbc:RegistrationName>
      </cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingSupplierParty>
  SET_CUSTOMER_PARTY
  SET_DELIVERY
</Invoice>
`;

export enum ZATCAPaymentMethods {
    CASH = "10",
    CREDIT = "30",
    BANK_ACCOUNT = "42",
    BANK_CARD = "48",
}

export enum ZATCAInvoiceTypes {
    INVOICE = "388",
    DEBIT_NOTE = "383",
    CREDIT_NOTE = "381",
}

export type ZATCAInvoiceCategory = "simplified" | "standard";

export interface ZATCACustomerInfo {
    VAT_name: string;
    VAT_number?: string;
    CRN_number?: string;
    scheme_id?: "CRN" | "NAT" | "TIN" | "IQA" | "OTH";
    street: string;
    building: string;
    plot_identification?: string;
    city_subdivision: string;
    city: string;
    postal_zone: string;
    country?: string;
}

export interface ZATCASimplifiedInvoiceLineItemDiscount {
    amount: number;
    reason: string;
}

export interface ZATCASimplifiedInvoiceLineItemTax {
    percent_amount: number;
}

export interface ZATCASimplifiedInvoiceLineItem {
    id: string;
    name: string;
    quantity: number;
    tax_exclusive_price: number;
    other_taxes?: ZATCASimplifiedInvoiceLineItemTax[];
    discounts?: ZATCASimplifiedInvoiceLineItemDiscount[];
    VAT_percent: number;
}

export interface ZATCASimplifiedInvoicCancelation {
    canceled_invoice_number: string | number;
    payment_method: ZATCAPaymentMethods;
    cancelation_type: ZATCAInvoiceTypes;
    reason: string;
}

export interface ZATCASimplifiedInvoiceProps {
    egs_info: EGSUnitInfo;
    invoice_uuid?: string;
    invoice_category?: ZATCAInvoiceCategory;
    invoice_counter_number: number;
    invoice_serial_number: string;
    issue_date: string;
    issue_time: string;
    supply_date?: string;
    payment_method?: ZATCAPaymentMethods;
    customer?: ZATCACustomerInfo;
    previous_invoice_hash: string;
    line_items?: ZATCASimplifiedInvoiceLineItem[];
    cancelation?: ZATCASimplifiedInvoicCancelation;
}

const buildCustomerPartyXML = (customer?: ZATCACustomerInfo): string => {
    if (!customer) {
        return `<cac:AccountingCustomerParty></cac:AccountingCustomerParty>`;
    }

    const schemeId = customer.scheme_id ?? "CRN";
    const partyIdXml = customer.CRN_number
        ? `<cac:PartyIdentification><cbc:ID schemeID="${schemeId}">${customer.CRN_number}</cbc:ID></cac:PartyIdentification>`
        : "";
    const plotXml = customer.plot_identification
        ? `<cbc:PlotIdentification>${customer.plot_identification}</cbc:PlotIdentification>`
        : "";
    const taxSchemeXml = customer.VAT_number
        ? `<cac:PartyTaxScheme><cbc:CompanyID>${customer.VAT_number}</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>`
        : `<cac:PartyTaxScheme><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>`;

    return `<cac:AccountingCustomerParty>
    <cac:Party>
      ${partyIdXml}
      <cac:PostalAddress>
        <cbc:StreetName>${customer.street}</cbc:StreetName>
        <cbc:BuildingNumber>${customer.building}</cbc:BuildingNumber>
        ${plotXml}
        <cbc:CitySubdivisionName>${customer.city_subdivision}</cbc:CitySubdivisionName>
        <cbc:CityName>${customer.city}</cbc:CityName>
        <cbc:PostalZone>${customer.postal_zone}</cbc:PostalZone>
        <cac:Country>
          <cbc:IdentificationCode>${customer.country ?? "SA"}</cbc:IdentificationCode>
        </cac:Country>
      </cac:PostalAddress>
      ${taxSchemeXml}
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>${customer.VAT_name}</cbc:RegistrationName>
      </cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingCustomerParty>`;
};

export default function populate(props: ZATCASimplifiedInvoiceProps): string {
    let populated_template = template;

    const category: ZATCAInvoiceCategory = props.invoice_category ?? "simplified";
    const subtype = category === "standard" ? "0100000" : "0200000";
    const invoiceUuid = props.invoice_uuid ?? uuidv4();

    if (category === "standard" && !props.customer) {
        throw new Error("Standard (B2B) invoice requires customer (buyer) details.");
    }

    populated_template = populated_template.replace("SET_INVOICE_SUBTYPE", subtype);
    populated_template = populated_template.replace(
        "SET_INVOICE_TYPE",
        props.cancelation ? props.cancelation.cancelation_type : ZATCAInvoiceTypes.INVOICE
    );

    if (props.cancelation) {
        populated_template = populated_template.replace(
            "SET_BILLING_REFERENCE",
            defaultBillingReference(props.cancelation.canceled_invoice_number)
        );
    } else {
        populated_template = populated_template.replace("SET_BILLING_REFERENCE", "");
    }

    const effectiveSupplyDate = props.supply_date ?? (category === "standard" ? props.issue_date : undefined);
    const deliveryXml = effectiveSupplyDate
        ? `<cac:Delivery><cbc:ActualDeliveryDate>${effectiveSupplyDate}</cbc:ActualDeliveryDate></cac:Delivery>`
        : "";

    populated_template = populated_template.replace("SET_INVOICE_SERIAL_NUMBER", props.invoice_serial_number);
    populated_template = populated_template.replace("SET_INVOICE_UUID", invoiceUuid);
    populated_template = populated_template.replace("SET_ISSUE_DATE", props.issue_date);
    populated_template = populated_template.replace("SET_ISSUE_TIME", props.issue_time);
    populated_template = populated_template.replace("SET_PREVIOUS_INVOICE_HASH", props.previous_invoice_hash);
    populated_template = populated_template.replace("SET_INVOICE_COUNTER_NUMBER", props.invoice_counter_number.toString());
    populated_template = populated_template.replace("SET_COMMERCIAL_REGISTRATION_NUMBER", props.egs_info.CRN_number);

    populated_template = populated_template.replace("SET_STREET_NAME", props.egs_info.location.street);
    populated_template = populated_template.replace("SET_BUILDING_NUMBER", props.egs_info.location.building);
    populated_template = populated_template.replace("SET_PLOT_IDENTIFICATION", props.egs_info.location.plot_identification);
    populated_template = populated_template.replace("SET_CITY_SUBDIVISION", props.egs_info.location.city_subdivision);
    populated_template = populated_template.replace("SET_CITY", props.egs_info.location.city);
    populated_template = populated_template.replace("SET_POSTAL_NUMBER", props.egs_info.location.postal_zone);

    populated_template = populated_template.replace("SET_VAT_NUMBER", props.egs_info.VAT_number);
    populated_template = populated_template.replace("SET_VAT_NAME", props.egs_info.VAT_name);
    populated_template = populated_template.replace("SET_CUSTOMER_PARTY", buildCustomerPartyXML(props.customer));
    populated_template = populated_template.replace("SET_DELIVERY", deliveryXml);

    return populated_template;
}
