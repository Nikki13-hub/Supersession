 /**
 * Copyright (c) 1998-2018 NetSuite, Inc.
 * 2955 Campus Drive, Suite 100, San Mateo, CA, USA 94403-2511
 * All Rights Reserved.
 *
 * This software is the confidential and proprietary information of
 * NetSuite, Inc. ("Confidential Information"). You shall not
 * disclose such Confidential Information and shall use it only in
 * accordance with the terms of the license agreement you entered into
 * with NetSuite.
 *
 *   Version    Date            Author                        Remarks
 *   1.00       Aug 09 2021    Sukhjeet Kaur                    Initial Version
 *
 * @NApiVersion 2.x
 * @NScriptType ClientScript
 */

define(['N/record', 'N/runtime', 'N/currentRecord', 'N/https', 'N/url', 'N/ui/message', 'N/ui/dialog'],
    function (record, runtime, currentRecord, https, url, message, dialog) {

        function isEmpty(value) {
            if (value == null) {
                return true;
            }
            if (value == undefined) {
                return true;
            }
            if (value == 'undefined') {
                return true;
            }
            if (value == '') {
                return true;
            }
            return false;
        }
        
        function pageInit(context) {
            try {
               
            } catch (e) {
                log.error("Error in pageInit", e.message);
            }
        }

        function showProcessingBanner() {

            var processingMessage = message.create({
                title: "Item is Deleted",
                message: "This item can not be created",
                type: message.Type.INFORMATION
            });

            processingMessage.show();
        }

        /**
         * Copy the Item.
         *
         * @param {string} recId
         */
        function customCopyItem(recId) {

            try{
                    var output = url.resolveRecord({
                        recordType: 'inventoryitem',
                        recordId: recId,
                        isEditMode: true,
                        params : { cp: 'T'}
                    });

                    var stDomain = url.resolveDomain({
                        hostType: url.HostType.APPLICATION,
                        accountId: runtime.accountId
                    });
                    var stRecordUrl = "https://" + stDomain + "" + output + "";

                    var processingMessage = message.create({
                        title: "Item Supersession",
                        message: "Redirecting to Item creation page...",
                        type: message.Type.INFORMATION
                    });
        
                    processingMessage.show();

                    window.open(stRecordUrl, "_self");
                } 
                catch (e) {
                    log.error('ERROR', e);
                }
        }

        return {
            pageInit: pageInit,
            customCopyItem: customCopyItem,
            showProcessingBanner: showProcessingBanner
        };
    });