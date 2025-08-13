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
 *
 * @NApiVersion 2.x
 * @NScriptType UserEventScript
 */
define(['./NS_LB_Item_Supersession.js', 'N/error', 'N/record', 'N/search', 'N/runtime', 'N/ui/serverWidget', 'N/ui/message', 'N/redirect', 'N/http'],
    function (NS_LB_Item_Supersession, error, record, search, runtime, ui, message, redirect, http) {
        var blsShowMessage;

        function beforeLoad(context) {
            try {
                log.debug('Before Load', '*** START ***');
                var eventType = context.type;
                log.debug('eventType beforeLoad', eventType);

                if (eventType != context.UserEventType.VIEW){
                    return true;
                }
                else{
                        var currentRecord = context.newRecord;

                        if (currentRecord.getValue('isinactive') == false 
                            && currentRecord.getValue('custitem_nsts_superseded_item') == false 
                            && isEmpty(currentRecord.getValue('custitem_nsts_superseding_item'))) {
                            context.form.addButton({
                                id: 'custpage_submititem',
                                label: 'Superseded Item',
                                functionName: "customCopyItem(" + currentRecord.id + ")"
                            });
                        }
        
                        context.form.clientScriptModulePath = './NS_HN_CL_Item_Button.js';
                }  
            } 
            catch (e) {
                log.error('ERROR', e);
            } 
            finally {
                log.debug('Before Load', '*** END ***');
            }
        }

        function afterSubmit(context) {
            var eventType = context.type;
            log.debug('eventType AfterSubmit', eventType);
            try {
                if ((eventType == context.UserEventType.CREATE)) {
                    log.debug('entered?');
                    var currentRecord = context.newRecord;
                    
                    var supersessionGroupId = currentRecord.getValue('custitem_item_supersession_grp_id') || 0;
                    
                    if (!isEmpty(currentRecord.getValue('custitem_item_supersession_grp_id'))){

                        log.debug('updating parent:' + supersessionGroupId, 'custitem_nsts_superseding_item : ' + currentRecord.id);

                        record.submitFields({
                            type: 'inventoryitem',
                            id: supersessionGroupId,
                            values: { 'custitem_nsts_superseded_item': 'T',
                                      'custitem_nsts_superseding_item':currentRecord.id
                                    },
                            options: {
                                enableSourcing: false,
                                ignoreMandatoryFields : true
                            }
                            });
                    }

                    //createItem(currentRecord, superceded_item, itemId);
                }

            } catch (e) {
                log.error('ERROR', e);
            } finally {
                log.debug('After Submit', '*** END ***');
            }
        }

        function createItem(currentRecord, superceded_item, itemId) {
		 try{
            if (isEmpty(superceded_item)) {
                return;
            } else {
                var returnData = NS_LB_Item_Supersession.getSuperceeded(superceded_item);
                log.debug('returnData', returnData);

                if (returnData > 0) {
                    log.debug('putting error');
                    displayBanner(superceded_item, itemId);
					return;

                } else {
                    // superceding is the source
                    // Eg. id = 25819112 id 20377
                    var superceding_item = superceded_item;
                    var returnData = NS_LB_Item_Supersession.getSuperceeding(superceding_item);
                    log.debug('returnData', returnData);
                    //create the record
                    if (!isEmpty(returnData)) {
                        var newGMItemrec = record.create({
                            type: 'customrecord_hendrick_gm_it_supersession',
                            isDynamic: true
                        });
                        // append the parent as well
                        var externalID = superceding_item.toString() + '_' + itemId.toString() + '_' + returnData;

                       // newGMItemrec.setValue('custrecord_hendrick_gm_superseded_item', itemId);

                       // newGMItemrec.setValue('custrecord_hendrick_gm_superseeding_item', superceding_item);
					   
                        newGMItemrec.setValue('custrecord_hendrick_gm_superseded_item', superceding_item);

                        newGMItemrec.setValue('custrecord_hendrick_gm_superseeding_item', itemId);
                        newGMItemrec.setValue('externalid', externalID);
                        newGMItemrec.setValue('parent', returnData);
                        var newGMItemrecId = newGMItemrec.save();
                        log.debug('newGMItemrec', newGMItemrec);
						 var rec = record.load({
								type: 'inventoryitem',
								id: superceded_item
							});

							rec.setValue('custitem_hd_superseding_item', itemId);
							rec.setValue('custitem_hag_superseded_item', true);
							 
							rec.save();
						return;
                    }
                }
                if (!isEmpty(itemId)) {
                    // 25835 Test Sukhjeet will take to the last if and create rec
                    var returnData1 = NS_LB_Item_Supersession.getSuperceeded(itemId);
                    log.debug('returnData1', returnData1);
                    if (returnData1 > 0) {
                        log.debug('putting error');
                        displayBanner(superceded_item, itemId);
						return;

                    } else {
                        log.debug('itemId', itemId);
                        var returnData2 = NS_LB_Item_Supersession.getSuperceeding(itemId);
                        log.debug('returnData2', returnData2);
                        if (returnData2 > 0) {
                            displayBanner(superceded_item, itemId);
							return;

                        }


                    }

                    if ((returnData1 === 0) && (returnData2 === 0)) {
                        log.debug("last if to create rec");

                        // superceded_item is what we have set in the "Superceding item" UI
                        var externalID = superceded_item.toString() + '_' + itemId.toString();
                        log.debug('externalID', externalID);
                        var newGMItemrec = record.create({
                            type: 'customrecord_hendrick_gm_it_supersession',
                            isDynamic: true
                        });
                        //newGMItemrec.setValue('custrecord_hendrick_gm_superseded_item', itemId);
                        //newGMItemrec.setValue('custrecord_hendrick_gm_superseeding_item', superceded_item);
						newGMItemrec.setValue('custrecord_hendrick_gm_superseded_item', superceded_item);
                        newGMItemrec.setValue('custrecord_hendrick_gm_superseeding_item', itemId);
                        newGMItemrec.setValue('externalid', externalID);

                        var newGMItemrecId = newGMItemrec.save();
                        log.debug('newGMItemrec', newGMItemrec);
						
						var rec = record.load({
								type: 'inventoryitem',
								id: superceded_item
							});

							rec.setValue('custitem_hd_superseding_item', itemId);
							rec.setValue('custitem_hag_superseded_item', true);
							 
							rec.save();
					 
						return;
                    }


                }
            }
			} catch (e) {
                log.error('ERROR', e);
            }
        }

            function displayBanner(superceded_item, itemId) {
			try{
                var rec = record.load({
                    type: 'inventoryitem',
                    id: superceded_item
                });

                rec.setValue('custitem_superseding_error', "Item exists");
                var test = rec.getValue('custitem_superseding_error');
                rec.save();
                var itemRecord = record.delete({
                    type: 'inventoryitem',
                    id: itemId,
                });

			} catch (e) {
                log.error('ERROR', e);
            }
            }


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

            return {
                beforeLoad: beforeLoad,
                afterSubmit: afterSubmit
            };
        }

    );