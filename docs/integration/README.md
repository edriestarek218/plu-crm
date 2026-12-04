# CRM to ERP handover

This directory is the package another developer can use to run PLU locally and to see which integration contracts are implemented. It contains no production credentials, no private customer records, and no client financial data.

Start with `LOCAL_SETUP.md`, then `CRM_CURRENT_STATE.md`. Implemented HTTP routes are only the two operations in `openapi.yaml` marked `implemented`. Everything marked `proposed` is a contract draft for the ERP developer. It is not a live connector.

PLU does not build the ERP. Do not point this package at a production database.
