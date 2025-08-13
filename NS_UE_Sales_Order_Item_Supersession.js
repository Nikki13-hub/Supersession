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
 *	Version	Date				Author								Remarks
 *	1.00		Oct 01 2021	Shalabh Saxena				Initial Version
 *	2.00		Nov 28 2023	Fred McIntyre 				Only run on create
 *
 * @NApiVersion 2.x
 * @NScriptType UserEventScript
 */
	/**
	* @param {error} error
	* @param {record} record
	* @param {runtime} runtime
	* @param {search} search
	*/

define(['N/error', 'N/record', 'N/runtime', 'N/search','./NS_LB_Item_Supersession.js'],
function(error, record, runtime, search, NS_LB_Item_Supersession) {

	function beforeSubmit(scriptContext){
		
//		if(scriptContext.type != scriptContext.UserEventType.CREATE && scriptContext.type != scriptContext.UserEventType.EDIT) {
		if(scriptContext.type != scriptContext.UserEventType.CREATE) {
			return;
		} else {
			try {
				var salesOrderRec = scriptContext.newRecord;
				salesOrderRec = NS_LB_Item_Supersession.salesOrderItemSupersession(salesOrderRec);
			} catch (err) {
				log.error('Error Updating Sales Order', err.message);
			}
			return true;
		}
	}

	return {
		beforeSubmit: beforeSubmit
	};

})