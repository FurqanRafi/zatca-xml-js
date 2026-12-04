# ZATCA Phase 2 Integration --- Sandbox REST API Implementation Guide

## 1. Project Scope

This document defines the **current development scope** for adding REST
APIs to the existing `zatca-xml-js` Node.js/TypeScript project.

The current objective is limited to:

-   Build REST APIs using Node.js, TypeScript, and Express.
-   Integrate the existing `zatca-xml-js` library with those APIs.
-   Test requests and responses using Swagger UI and Postman.
-   Connect to the **ZATCA Sandbox environment only**.
-   Store temporary EGS, certificate, invoice, ICV, and PIH data in a
    local JSON file.
-   Verify that API requests and responses have a consistent, usable
    JSON contract.

### Explicitly Out of Scope for Now

The following are not part of the current implementation:

-   MongoDB, PostgreSQL, MySQL, or any other database.
-   Simulation environment integration.
-   Production environment integration or go-live.
-   Multi-server or horizontally scaled deployment.
-   Production-grade queue infrastructure.
-   Production secret-manager/KMS integration.
-   Frontend application development.

These can be considered in a later phase. Do not add unnecessary
complexity to the current Sandbox API-testing project.

> **Important:** Local JSON storage is a temporary testing solution. It
> is suitable for a controlled, single-process local development setup,
> not a production database replacement.

------------------------------------------------------------------------

## 2. What We Are Building

The system will expose our own REST API. The API will receive normal
JSON from Postman or Swagger, call the existing ZATCA library,
communicate with ZATCA Sandbox, save the result locally, and return a
structured JSON response.

``` text
Postman / Swagger UI
        |
        v
Node.js + Express REST API
        |
        v
Validation + Controllers + Services
        |
        v
Existing zatca-xml-js Library
        |
        v
ZATCA Sandbox APIs
        |
        v
Local JSON Storage
        |
        v
JSON API Response
```

The caller should not need to generate XML, calculate hashes, create
signatures, or manually call ZATCA endpoints. The backend handles those
operations internally through the library and the integration services.

### Main Components

  -----------------------------------------------------------------------
  Component                           Responsibility
  ----------------------------------- -----------------------------------
  Express REST API                    Receives HTTP requests and returns
                                      JSON responses

  Zod                                 Validates incoming request bodies
                                      and parameters

  Controllers                         Handles HTTP-level request/response
                                      logic

  Services                            Implements onboarding, compliance,
                                      and invoice workflows

  `zatca-xml-js`                      Reuses existing XML, CSR, signing,
                                      hash, QR, and ZATCA API
                                      functionality where verified

  Local JSON storage                  Saves EGS, certificate metadata,
                                      invoice records, counters, and API
                                      results

  Swagger UI                          Documents and manually tests our
                                      REST APIs

  Postman                             Tests API requests, responses, and
                                      error scenarios
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 3. Technology Stack

### Existing project stack

The current repository documentation identifies these existing
dependencies and tools:

-   Node.js
-   TypeScript
-   Axios
-   `fast-xml-parser`
-   `lodash`
-   `xmldom`
-   `xmldsigjs`
-   Node.js `crypto`
-   `@fidm/x509`
-   OpenSSL CLI
-   `moment`
-   `uuid`

These are part of the existing library. Before changing or upgrading
them, inspect the actual repository and verify compatibility with the
installed Node.js version.

### Packages for the REST API layer

Install only the packages needed for the API layer:

``` bash
npm install express dotenv zod swagger-ui-express
npm install -D @types/express @types/swagger-ui-express tsx
```

Do not install a database package because database integration is not in
the current scope.

If the repository already has a suitable package or version, reuse it
instead of adding a duplicate dependency.

------------------------------------------------------------------------

## 4. Current Environment Configuration

For this development phase, configure **Sandbox only**.

Example `.env`:

``` env
PORT=3000
NODE_ENV=development
ZATCA_ENV=sandbox

STORAGE_FILE=./data/sandbox-storage.json

API_KEY=
OPENSSL_BIN=
LOG_LEVEL=debug
```

### Configuration rules

-   `ZATCA_ENV` must be `sandbox` for the current implementation.
-   Do not expose environment selection in the public API request body.
-   Keep the Sandbox base URL in one central configuration module.
-   Confirm the exact current Sandbox base URL and endpoint paths
    against the current official ZATCA Developer Portal Swagger
    documentation and the library's implementation before making calls.
-   Do not assume that changing an environment variable later makes
    Sandbox certificates valid in Simulation or Production. Certificates
    and credentials are environment-specific.
-   `API_KEY` may be optional for local-only testing, but if enabled,
    requests must include the configured `x-api-key` header.
-   Never commit `.env`, private keys, secrets, or runtime storage files
    to Git.

Example `.gitignore` additions:

``` gitignore
.env
data/*.json
*.pem
*.key
*.p12
*.pfx
```

The ignore patterns should be reviewed against the repository's actual
key/certificate file formats. Keep `.env.example` in source control,
without real secrets.

------------------------------------------------------------------------

## 5. Recommended Folder Structure

Keep the existing ZATCA library and add a separate REST API layer.

``` text
zatca-xml-js/
├── src/
│   ├── zatca/                         # Existing ZATCA library
│   │
│   └── server/                        # New REST API layer
│       ├── index.ts                   # Server entry point
│       ├── app.ts                     # Express app and middleware
│       ├── config.ts                  # Environment/config validation
│       │
│       ├── routes/
│       │   └── v1/
│       │       ├── egs.routes.ts
│       │       └── invoices.routes.ts
│       │
│       ├── controllers/
│       │   ├── egs.controller.ts
│       │   └── invoice.controller.ts
│       │
│       ├── services/
│       │   ├── egs.service.ts
│       │   ├── compliance.service.ts
│       │   ├── certificate.service.ts
│       │   └── invoice.service.ts
│       │
│       ├── validators/
│       │   ├── egs.schema.ts
│       │   └── invoice.schema.ts
│       │
│       ├── mappers/
│       │   └── invoice.mapper.ts
│       │
│       ├── storage/
│       │   ├── storage.interface.ts
│       │   └── json.storage.ts
│       │
│       ├── middleware/
│       │   ├── api-key.ts
│       │   ├── validate.ts
│       │   └── error-handler.ts
│       │
│       ├── utils/
│       │   ├── response.ts
│       │   └── egs-lock.ts
│       │
│       └── openapi/
│           └── openapi.ts
│
├── data/
│   └── sandbox-storage.json           # Runtime local test data; gitignored
│
├── docs/
│   └── postman/
│       └── ZATCA-Sandbox.postman_collection.json
│
├── .env.example
└── package.json
```

The API layer must call the existing library through service functions.
Avoid duplicating XML generation, hashing, signing, or QR logic in
controllers.

------------------------------------------------------------------------

## 6. Local JSON Storage

No database will be used in the current phase.

Create a local file:

``` text
data/sandbox-storage.json
```

A possible data structure:

``` json
{
  "egsUnits": {},
  "invoices": {}
}
```

An EGS record should store the information needed to continue the
Sandbox workflow, for example:

-   Internal EGS ID
-   EGS/business metadata
-   Environment (`sandbox`)
-   Compliance certificate and secret, if returned
-   Compliance request ID
-   Production CSID and secret, if returned by the Sandbox workflow
-   EGS lifecycle status
-   Current ICV
-   Previous invoice hash
-   Created/updated timestamps

An invoice record should store:

-   Internal invoice ID
-   EGS ID
-   Invoice UUID and invoice number
-   Invoice type and document type
-   ICV and PIH
-   Invoice hash
-   Signed XML
-   QR value
-   ZATCA submission status
-   Clearance XML, when returned
-   ZATCA response and validation results
-   Attempt count and timestamps

### Local JSON storage rules

1.  Keep the storage file outside the source-code folders.
2.  Add the runtime data folder to `.gitignore`.
3.  Use a storage service/interface so the rest of the application does
    not directly read or write JSON files.
4.  Write updates safely using a temporary file and rename strategy.
5.  Handle missing or invalid JSON files gracefully.
6.  Do not return private keys, certificate secrets, or internal
    credentials in API responses.
7.  Use a per-EGS in-process lock while assigning ICV and updating PIH.
8.  Do not run multiple server processes against the same JSON file.
9.  Back up test data if it is needed, but never treat a local JSON
    backup as a secure production backup.

> **Limitation:** An in-memory lock only coordinates requests inside one
> Node.js process. It does not coordinate multiple processes or servers.
> The current project must be run as one local server process while
> using JSON storage.

------------------------------------------------------------------------

## 7. API Contract

All application endpoints will use the versioned prefix:

``` text
/api/v1
```

The application API accepts business JSON. It should not require the
caller to send signed XML, invoice hashes, private keys, or ZATCA
credentials.

### Standard response format

Success response:

``` json
{
  "success": true,
  "data": {},
  "warnings": [],
  "errors": []
}
```

Error response:

``` json
{
  "success": false,
  "data": null,
  "warnings": [],
  "errors": [
    {
      "code": "VALIDATION_ERROR",
      "message": "The invoice date is invalid",
      "field": "issueDate",
      "source": "API"
    }
  ]
}
```

For ZATCA validation errors, preserve the original ZATCA rule code and
useful message. Do not discard the original response details when
mapping them to the application response.

### Suggested HTTP status codes

  -----------------------------------------------------------------------
  HTTP status                         Meaning
  ----------------------------------- -----------------------------------
  `200`                               Request completed successfully

  `201`                               EGS or invoice resource created

  `400`                               Invalid request data

  `401`                               API key missing or invalid, when
                                      API-key protection is enabled

  `404`                               EGS or invoice not found

  `409`                               EGS is not in a state that allows
                                      the requested operation

  `422`                               ZATCA business/XML validation
                                      rejection

  `502`                               Upstream ZATCA service returned an
                                      upstream failure

  `504`                               ZATCA request timed out and the
                                      final result could not be confirmed
  -----------------------------------------------------------------------

The HTTP status and the ZATCA business status are different concepts.
Preserve both.

------------------------------------------------------------------------

## 8. Our REST API Endpoints

These are **our application's endpoints**, not the ZATCA endpoints.

  ------------------------------------------------------------------------------------------------------
  \#                Method            Endpoint                                         Purpose
  ----------------- ----------------- ------------------------------------------------ -----------------
  1                 `POST`            `/api/v1/egs`                                    Create/onboard an
                                                                                       EGS and request
                                                                                       its Compliance
                                                                                       CSID

  2                 `GET`             `/api/v1/egs/:egsId`                             Get EGS details
                                                                                       and lifecycle
                                                                                       status

  3                 `POST`            `/api/v1/egs/:egsId/compliance`                  Run the required
                                                                                       Sandbox
                                                                                       compliance sample
                                                                                       checks

  4                 `GET`             `/api/v1/egs/:egsId/compliance`                  Get saved
                                                                                       compliance
                                                                                       results

  5                 `POST`            `/api/v1/egs/:egsId/production-csid`             Request the
                                                                                       Sandbox
                                                                                       workflow's
                                                                                       production CSID
                                                                                       after compliance

  6                 `PATCH`           `/api/v1/egs/:egsId/production-csid`             Renew the
                                                                                       relevant
                                                                                       certificate, if
                                                                                       supported and
                                                                                       testable in the
                                                                                       current Sandbox
                                                                                       workflow

  7                 `POST`            `/api/v1/egs/:egsId/invoices`                    Generate and
                                                                                       submit an
                                                                                       invoice, credit
                                                                                       note, or debit
                                                                                       note

  8                 `GET`             `/api/v1/egs/:egsId/invoices`                    List saved
                                                                                       invoices for an
                                                                                       EGS

  9                 `GET`             `/api/v1/egs/:egsId/invoices/:invoiceId`         Get one saved
                                                                                       invoice and its
                                                                                       response

  10                `POST`            `/api/v1/egs/:egsId/invoices/:invoiceId/retry`   Controlled
                                                                                       recovery for an
                                                                                       eligible
                                                                                       failed/pending
                                                                                       submission
  ------------------------------------------------------------------------------------------------------

The endpoint list is an application API design. It can be adjusted as
implementation details become clear, while keeping the API contract
consistent.

### Endpoint 1: Create EGS

``` http
POST /api/v1/egs
Content-Type: application/json
```

Example request:

``` json
{
  "otp": "123345",
  "solutionName": "MyPOS",
  "egs": {
    "customId": "EGS1-001",
    "model": "POS-1",
    "crnNumber": "1010010000",
    "vatName": "Company LLC",
    "vatNumber": "300000000000003",
    "branchName": "Main Branch",
    "branchIndustry": "Retail",
    "location": {
      "city": "Riyadh",
      "citySubdivision": "Olaya",
      "street": "King Fahd Road",
      "plotIdentification": "1234",
      "building": "1234",
      "postalZone": "12211"
    }
  }
}
```

The OTP shown is an example from the existing project guide. Verify the
currently supported Sandbox OTP and CSR requirements against the library
and official Sandbox documentation before testing.

Expected response shape:

``` json
{
  "success": true,
  "data": {
    "egsId": "generated-internal-id",
    "environment": "sandbox",
    "status": "COMPLIANCE_CSID_ISSUED",
    "complianceRequestId": "zatca-request-id"
  },
  "warnings": [],
  "errors": []
}
```

The response must not expose private keys or certificate secrets.

### Endpoint 2: Get EGS

``` http
GET /api/v1/egs/:egsId
```

Return the EGS's internal ID, environment, status, compliance state, and
safe certificate metadata such as expiry date when available. Never
return secret credentials.

### Endpoint 3: Run Compliance Checks

``` http
POST /api/v1/egs/:egsId/compliance
Content-Type: application/json
```

The backend generates the relevant sample documents, signs them with the
compliance certificate, and sends them to the ZATCA Compliance Invoice
API.

The current guide proposes testing simplified and standard invoices,
credit notes, and debit notes. Treat the exact required sample matrix
and number of calls as something to verify against the current official
Sandbox instructions and the library's actual support. Do not hardcode a
successful result without checking every ZATCA response.

### Endpoint 4: Get Compliance Results

``` http
GET /api/v1/egs/:egsId/compliance
```

Return saved sample-check results, including document type, invoice
type, result, warnings, and validation errors.

### Endpoint 5: Request Production CSID in the Sandbox workflow

``` http
POST /api/v1/egs/:egsId/production-csid
Content-Type: application/json
```

This operation should only be allowed after the required compliance
checks have passed. Follow the exact current ZATCA Sandbox sequence and
request schema.

### Endpoint 6: Certificate Renewal

``` http
PATCH /api/v1/egs/:egsId/production-csid
Content-Type: application/json
```

Example:

``` json
{
  "otp": "sandbox-or-portal-issued-otp"
}
```

Implement and test this endpoint only if the current Sandbox workflow
and library support the renewal operation. Do not assume renewal can be
validated using the same test procedure as a real Production
certificate.

### Endpoint 7: Create and Submit Invoice

``` http
POST /api/v1/egs/:egsId/invoices
Content-Type: application/json
```

Example request:

``` json
{
  "invoiceType": "standard",
  "documentType": "invoice",
  "invoiceNumber": "INV-1001",
  "issueDate": "2026-12-04",
  "issueTime": "10:15:00",
  "supplyDate": "2026-12-04",
  "paymentMethod": "bank_card",
  "buyer": {
    "name": "Buyer Co",
    "vatNumber": "311111111111113",
    "street": "Prince Sultan Road",
    "building": "1234",
    "citySubdivision": "Al Rawdah",
    "city": "Jeddah",
    "postalZone": "21411",
    "country": "SA"
  },
  "reference": null,
  "lineItems": [
    {
      "id": "1",
      "name": "Item A",
      "quantity": 2,
      "unitPrice": 100,
      "vatPercent": 15,
      "vatCategory": "S",
      "discounts": []
    }
  ]
}
```

Request validation should enforce conditional rules:

-   `invoiceType`: `simplified` or `standard`.
-   `documentType`: `invoice`, `credit_note`, or `debit_note`.
-   Standard invoices require the applicable buyer information.
-   Required supply/delivery information must follow the current invoice
    type and ZATCA XML rules.
-   Credit and debit notes require the applicable original-invoice
    reference and reason.
-   Numeric values, dates, currency, tax categories, and totals must be
    validated.
-   The exact payment-method values and tax-category rules must match
    the XML standard and library mapping.

Do not assume that this sample JSON contains every field required for
every Saudi VAT scenario. The final schema must be checked against the
current ZATCA XML Implementation Standard and Data Dictionary.

Expected response shape:

``` json
{
  "success": true,
  "data": {
    "invoiceId": "generated-internal-invoice-id",
    "uuid": "generated-invoice-uuid",
    "icv": 1,
    "invoiceHash": "base64-hash",
    "previousInvoiceHash": "base64-previous-hash",
    "zatcaStatus": "REPORTED",
    "qrCode": "base64-tlv-value",
    "signedXml": "base64-or-xml-as-defined-by-the-API-contract",
    "clearedXml": null,
    "zatcaResponse": {}
  },
  "warnings": [],
  "errors": []
}
```

For a standard invoice, return the cleared XML when ZATCA returns it.
For simplified invoices, preserve the signed invoice and the actual
Reporting response. Do not fabricate `REPORTED`, `CLEARED`, or any other
status; derive it from the actual ZATCA response.

### Endpoint 8: List Invoices

``` http
GET /api/v1/egs/:egsId/invoices
```

Return locally stored invoices for the specified EGS. Add basic
pagination only if it is useful for the test dataset.

### Endpoint 9: Get Invoice

``` http
GET /api/v1/egs/:egsId/invoices/:invoiceId
```

Return the stored invoice, safe XML/QR fields, ICV, PIH, hash, ZATCA
status, warnings, errors, and submission history where available.

### Endpoint 10: Retry an Eligible Submission

``` http
POST /api/v1/egs/:egsId/invoices/:invoiceId/retry
```

Do not blindly retry every invoice. A timeout may mean that ZATCA
processed the request but the application did not receive the response.
Preserve an `UNKNOWN` or equivalent state and reconcile it according to
the available ZATCA workflow before resubmitting.

For the current local testing phase, implement only the retry scenarios
that can be safely identified and tested.

------------------------------------------------------------------------

## 9. Invoice Processing Flow

The invoice service should follow a controlled sequence:

``` text
Receive JSON request
        |
        v
Validate request
        |
        v
Load EGS and check its status
        |
        v
Assign invoice UUID and ICV
        |
        v
Read previous invoice hash (PIH)
        |
        v
Generate invoice XML
        |
        v
Validate XML and business rules
        |
        v
Calculate invoice hash and sign XML
        |
        v
Generate the required QR data
        |
        v
Save invoice and submission state locally
        |
        v
Choose submission route
        |
        +-----------------------------+
        |                             |
        v                             v
Simplified invoice              Standard invoice
        |                             |
        v                             v
Reporting API                   Clearance API
        |                             |
        +--------------+--------------+
                       |
                       v
              Process actual response
                       |
                       v
             Update local JSON record
                       |
                       v
              Return JSON API response
```

### Simplified invoice

The simplified invoice workflow uses the Reporting API. The invoice is
signed locally before submission. Follow the current ZATCA requirements
for reporting deadlines and response handling.

### Standard invoice

The standard invoice workflow uses the Clearance API. The application
must wait for the actual clearance response and preserve the cleared XML
returned by ZATCA.

### Credit and debit notes

Credit and debit notes must include the required reference to the
original invoice and follow the correct Reporting or Clearance route
based on their invoice category.

------------------------------------------------------------------------

## 10. ICV and PIH Handling for Local Testing

ICV and PIH are important and must be tested even when using JSON
storage.

For each EGS:

-   Maintain its own ICV sequence.
-   Store the previous invoice hash.
-   Use the correct initial PIH value specified by the applicable ZATCA
    standard.
-   Ensure each invoice uses the correct next ICV and previous hash.
-   Do not let two concurrent requests for the same EGS receive the same
    ICV.
-   Keep compliance sample invoices separate from the actual invoice
    counter/hash chain, according to the applicable ZATCA workflow.

### Important failure handling

Do not treat every HTTP timeout as a confirmed failure. Store a
submission state such as `SUBMISSION_UNKNOWN` when the application
cannot establish whether ZATCA processed the request.

Do not create a new invoice or reuse an ICV automatically until the
previous submission's state has been handled safely.

The exact ICV/PIH update point and recovery behavior must be verified
against the official standard and the actual ZATCA response workflow.
Avoid implementing a simplistic rule such as "always increment and
update the chain regardless of the submission outcome" without
confirming the required behavior.

------------------------------------------------------------------------

## 11. Swagger UI and Postman

Swagger UI and Postman are the testing interface for this project. A
frontend is not required.

### Swagger

Expose the application API documentation at:

``` text
http://localhost:3000/api-docs
```

Swagger must describe:

-   All application endpoints
-   Request body schemas
-   Path parameters
-   Response schemas
-   Error responses
-   Authentication header, if enabled

Swagger documents **our Node.js API**. It does not automatically
document or replace ZATCA's own API documentation.

### Postman

Create a collection:

``` text
docs/postman/ZATCA-Sandbox.postman_collection.json
```

Suggested collection variables:

-   `baseUrl`
-   `apiKey`
-   `egsId`
-   `invoiceId`

Use Postman to test successful and unsuccessful requests, including
missing fields, invalid values, EGS not found, invalid lifecycle state,
and ZATCA validation responses.

------------------------------------------------------------------------

## 12. Recommended Implementation Roadmap

Implement and verify one stage at a time.

### Phase 1 --- Inspect the existing library

-   Inspect the current repository branch and source files.
-   Confirm which methods actually exist.
-   Verify CSR generation and OpenSSL execution.
-   Verify the Sandbox URL and request headers.
-   Verify XML generation, canonicalization, hash, signature, and QR
    generation.
-   Identify missing standard-invoice and Clearance support.
-   Confirm actual response parsing, including HTTP `200` and `202`
    where applicable.

**Completion condition:** A written list of verified working functions,
defects, and missing functions.

### Phase 2 --- Fix only the required Sandbox library issues

-   Correct the Sandbox base URL if the existing one is outdated.
-   Fix platform-specific temporary file paths.
-   Generate a unique UUID for every invoice.
-   Ensure invoice type/document type mapping is correct.
-   Correct response and error parsing.
-   Verify the signing certificate selection.
-   Verify XML hash/signature after each XML template change.

Do not build Simulation/Production environment switching as part of the
current task.

**Completion condition:** Existing library examples work against Sandbox
and return inspectable responses.

### Phase 3 --- Build the Express API skeleton

-   Install the API dependencies.
-   Create Express app and server entry point.
-   Add `/health`.
-   Add request validation middleware.
-   Add a consistent error handler.
-   Add Swagger UI at `/api-docs`.

**Completion condition:** Server starts and Swagger displays the API
contract.

### Phase 4 --- Implement local JSON storage

-   Define the storage interface.
-   Implement JSON read/write methods.
-   Add safe file writes.
-   Add a per-EGS in-process lock.
-   Add runtime storage to `.gitignore`.

**Completion condition:** EGS and invoice test records persist after
server restart, and parallel local requests do not assign duplicate ICV
values within the single server process.

### Phase 5 --- Implement EGS onboarding

-   Create EGS endpoint.
-   Generate keys and CSR through the existing library.
-   Request Compliance CSID from Sandbox.
-   Store the returned non-public credentials safely for local testing.
-   Return only safe EGS metadata to the caller.

**Completion condition:** A Sandbox EGS record is saved and its
lifecycle status is correct.

### Phase 6 --- Implement compliance checks

-   Generate the required sample documents.
-   Submit them to the Compliance Invoice API.
-   Save each actual response.
-   Return pass/fail results and ZATCA validation details.
-   Verify the exact required sample matrix against current Sandbox
    instructions.

**Completion condition:** Every attempted compliance sample has a
recorded, inspectable result.

### Phase 7 --- Implement Sandbox Production CSID workflow

-   Enforce successful compliance state before the request.
-   Request the relevant Sandbox Production CSID.
-   Store certificate metadata and credentials safely for local testing.
-   Verify the resulting EGS state.

**Completion condition:** The Sandbox EGS reaches the appropriate ready
state.

### Phase 8 --- Implement invoices

First implement simplified invoices, then standard invoices.

-   Generate XML.
-   Validate XML.
-   Calculate hash.
-   Sign invoice.
-   Generate QR data.
-   Manage ICV and PIH.
-   Submit simplified invoices through Reporting.
-   Submit standard invoices through Clearance.
-   Save actual ZATCA responses and statuses.
-   Add credit/debit notes after the invoice flows are verified.

**Completion condition:** Request/response and stored invoice data are
verified for each supported document flow.

### Phase 9 --- Finish API testing

-   Test all endpoints in Swagger.
-   Import and test the Postman collection.
-   Test valid and invalid payloads.
-   Test unknown EGS and invoice IDs.
-   Test invalid EGS lifecycle transitions.
-   Test ZATCA validation errors and warnings.
-   Test timeout/unknown submission handling.
-   Test local JSON persistence and ICV sequencing.

**Completion condition:** The API contract behaves consistently and the
results match actual Sandbox responses.

------------------------------------------------------------------------

## 13. Important Sandbox Testing Notes

1.  Sandbox is the only target for this phase.
2.  Use only the current Sandbox endpoint paths, credentials, and OTP
    procedure confirmed by the official Developer Portal and the
    library.
3.  Do not assume Sandbox certificate behavior is identical to
    Production.
4.  Do not treat successful Sandbox tests as proof of Production
    approval.
5.  Verify XML and QR independently with the official ZATCA Compliance
    and Enablement Toolbox where applicable.
6.  Preserve ZATCA response bodies, validation codes, warnings, and
    errors for debugging.
7.  A successful HTTP response does not always mean that every business
    validation passed. Inspect the response body.
8.  Never invent a successful invoice status in the API response.

------------------------------------------------------------------------

## 14. Current Scope vs Future Scope

  Feature                          Current phase   Future phase
  -------------------------------- --------------- ------------------------------------
  Node.js + TypeScript + Express   Yes             Continue
  REST API endpoints               Yes             Extend if needed
  Swagger UI                       Yes             Continue
  Postman collection               Yes             Continue
  ZATCA Sandbox                    Yes             Continue
  Local JSON storage               Yes             Replace when appropriate
  MongoDB/PostgreSQL               No              Optional future decision
  Simulation environment           No              Later
  Production environment           No              Later
  Production deployment            No              Later
  Distributed queues               No              Only if future scale requires
  Production secret manager/KMS    No              Required before production
  Frontend                         No              Not needed for current API testing

------------------------------------------------------------------------

## 15. Final Development Decision

The current approach is appropriate for a **Sandbox API integration and
request/response testing project**:

-   Keep the existing `zatca-xml-js` library.
-   Add a separate Express REST API layer.
-   Use Swagger UI and Postman instead of building a frontend.
-   Use a local JSON file for temporary test data.
-   Implement only the Sandbox workflow.
-   Keep the API request and response contract consistent.
-   Verify the actual XML, hash, signature, QR, and ZATCA responses
    rather than assuming the library is correct.

Do not add a database or production infrastructure just for this testing
phase. At the same time, do not label the current JSON-based
implementation production-ready.

**The immediate goal is simple:** send valid JSON to our Node.js API,
let the backend perform the ZATCA Sandbox workflow, save the test result
locally, and return a clear, accurate JSON response.

------------------------------------------------------------------------

## 16. References to Verify During Development

Use the current official ZATCA material as the source of truth for API
paths, headers, request schemas, response schemas, XML rules,
certificate workflows, and compliance requirements.

-   ZATCA E-Invoicing portal:
    https://zatca.gov.sa/en/E-Invoicing/Pages/default.aspx
-   ZATCA Developer Portal Manual:
    https://zatca.gov.sa/en/E-Invoicing/Introduction/Guidelines/Documents/DEVELOPER-PORTAL-MANUAL.pdf

The existing repository's README, source code, examples, and current
Developer Portal Swagger definitions must also be inspected before
finalizing implementation details.

> This guide is an implementation plan for local Sandbox testing. It is
> not a statement that the existing library has already passed ZATCA
> validation or that the described endpoints are already implemented.
