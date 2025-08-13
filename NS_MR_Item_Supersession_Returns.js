/**
 * Copyright (c) 1998-2021 NetSuite, Inc.
 * 2955 Campus Drive, Suite 100, San Mateo, CA, USA 94403-2511
 * All Rights Reserved
 *
 * This software is the confidential and proprietary information of NetSuite, Inc.  ('Confidential Information').
 * You shall not disclose such Confidential Information and shall use it only in accordance with the terms of the license
 * you entered into with NetSuite
 */

/**
 * @NApiVersion 2.x
 * @NModuleScope Public
 * @author: Shalabh Saxena
 * @NScriptType MapReduceScript
 *
 * Version      Date        Author        Remarks
 * 1.0          10/08/2021  Shalabh Saxena  Initial Version
 */


 define(['N/error', 'N/record', 'N/runtime', 'N/search','N/email','SuiteScripts/_nscs/Libraries/NSUtilvSS2','./NS_LB_Item_Supersession.js'],
 /**
  * @param {error} error
  * @param {record} record
  * @param {runtime} runtime
  * @param {search} search
  */
 function(error, record, runtime, search,email, NSUtil,NS_LB_Item_Supersession) {

        function isEmpty(value) {
            if (value == null)
                return true;
            if (value == undefined)
                return true;
            if (value == 'undefined')
                return true;
            if (value == '')
                return true;
            return false;
        }

        function isObjectEmpty(obj) {
            if (Object.getOwnPropertyNames) {
                return (Object.getOwnPropertyNames(obj).length === 0);
            } else {
                var k;
                for (k in obj) {
                    if (obj.hasOwnProperty(k)) {
                        return false;
                    }
                }
                return true;
            }
        }

        /**
             * Marks the beginning of the Map/Reduce process and generates input data.
             *
             * @typedef {Object} ObjectRef
             * @property {number} id - Internal ID of the record instance
             * @property {string} type - Record type id
             *
             * @return {Array|Object|Search|RecordRef} inputSummary
             * @since 2015.1
             */
        function getInputData() {

            try{
                    var objItemSupersessionReturns = NSUtil.getPreferences([
                        'custrecord_is_backordered_saved_search'
                    ]);

                    return search.load({
                        id: objItemSupersessionReturns['custrecord_is_backordered_saved_search'].value
                    });

            }
            catch(err){

                log.error('getInputData', JSON.stringify(error));

            }
        }

        /**
         * Executes when the reduce entry point is triggered and applies to each group.
         *
         * @param {ReduceSummary} context - Data collection containing the groups to process through the reduce stage
         * @since 2015.1
         */
        function reduce(context) {

            try{
                    var values = context.values[0];

                    var salesOrderBackOrderedObj = record.load({
                        type: record.Type.SALES_ORDER,
                        id: JSON.parse(values).values["GROUP(internalid)"].value,
                        isDynamic: false
                    });

                    salesOrderBackOrderedObj =  NS_LB_Item_Supersession.salesOrderItemSupersessionReturns(salesOrderBackOrderedObj);

                    var salesOrderBackOrderedInternalId = salesOrderBackOrderedObj.save();

                    log.debug('Sales Order Updated', salesOrderBackOrderedInternalId);

            }
            catch(err){

                log.error('Error in Reduce',err);
            }
        }

        /**
         * Executes when the summarize entry point is triggered and applies to the result set.
         *
         * @param {Summary} summary - Holds statistics regarding the execution of a map/reduce script
         * @since 2015.1
         */
        function summarize(summary) {

            try{

                    log.audit('Number of queues', summary.concurrency);

                    if (summary.inputSummary.error) {
                        log.error('Input Error', summary.inputSummary.error);
                    }
                    summary.mapSummary.errors.iterator().each(function(code, message) {
                        log.error('Map Error: ' + code, message);
                        return true;
                    });
                    summary.reduceSummary.errors.iterator().each(function(code, message) {
                        log.error('Reduce Error: ' + code, message);
                        return true;
                    });
            }
            catch(err){

                log.error('Error in Summarizw',error.toString());
            }
        }

        return {
            getInputData: getInputData,
            reduce: reduce,
            summarize: summarize
        };

 });
    