/**
* Copyright (c) 1998-2019 NetSuite, Inc.
* 2955 Campus Drive, Suite 100, San Mateo, CA, USA 94403-2511
* All Rights Reserved
*
* This software is the confidential and proprietary information of NetSuite, Inc.  ('Confidential Information').
* You shall not disclose such Confidential Information and shall use it only in accordance with the terms of the license
* you entered into with NetSuite
*/

/**
* @NApiVersion 2.1
* @NModuleScope Public
* @author: Shalabh Saxena
* @NScriptType UserEventScript
*
* Version	 Date		Author		 Remarks
* 1.0		 10/01/2021  Shalabh Saxena  Initial Version
* 2.0		 20/01/2021  Shalabh Saxena  SWADI specific Updates for Field Mappings
* 3.0		 22/07/2022  P Ries		 Handle Ford Part #s with dashes
* 4.0		 08/02/2022  S Saxena		Correction for Field Mappings
*/

define(['N/error', 'N/record', 'N/runtime', 'N/search','SuiteScripts/_nscs/Libraries/NSUtilvSS2'],
/**
 * @param {error} error
 * @param {record} record
 * @param {search} search
 */
function(error, record, runtime, search,NSUtil) {

	function isEmpty(stValue) {
		return ((stValue === '' || stValue == null || stValue == undefined)
			|| (stValue.constructor === Array && stValue.length == 0)
			|| (stValue.constructor === Object && (function(v) {for (let k in v)return false;return true;})(stValue)));
	};

	function getAllResults(objSearch, maxResults) {
		let intPageSize = 1000;
		// limit page size if the maximum is less than 1000
		if (maxResults && maxResults < 1000) {
			intPageSize = maxResults;
		}
		let objResultSet = objSearch.runPaged({
			pageSize : intPageSize
		});
		let arrReturnSearchResults = [];
		let j = objResultSet.pageRanges.length;
		// retrieve the correct number of pages. page count = maximum / 1000
		if (j && maxResults) {
			j = Math.min(Math.ceil(maxResults / intPageSize), j);
		}
		for (let i = 0; i < j; i++) {
			let objResultSlice = objResultSet.fetch({
				index : objResultSet.pageRanges[i].index
			});
			arrReturnSearchResults = arrReturnSearchResults.concat(objResultSlice.data);
		}
		if (maxResults) {
			return arrReturnSearchResults.slice(0, maxResults);
		} else {
			return arrReturnSearchResults;
		}
	}

	let __assign = (this && this.__assign) || function () {
		__assign = Object.assign || function(t) {
			for (let s, i = 1, n = arguments.length; i < n; i++) {
				s = arguments[i];
				for (let p in s) if (Object.prototype.hasOwnProperty.call(s, p))
					t[p] = s[p];
			}
			return t;
		};
		return __assign.apply(this, arguments);
	};

	function loadItem(id) {
		let CONST_ITEMTYPE = {
			'Assembly' : 'assemblyitem',
			'Description' : 'descriptionitem',
			'Discount' : 'discountitem',
			'GiftCert' : 'giftcertificateitem',
			'InvtPart' : 'inventoryitem',
			'Group' : 'itemgroup',
			'Kit' : 'kititem',
			'Markup' : 'markupitem',
			'NonInvtPart' : 'noninventoryitem',
			'OthCharge' : 'otherchargeitem',
			'Payment' : 'paymentitem',
			'Service' : 'serviceitem',
			'Subtotal' : 'subtotalitem'
		};
		try {
			let itemObj = search.lookupFields({
				type: search.Type.ITEM,
				id: id,
				columns: ['type']
			});
			
			let itemType = itemObj.type[0].value;
			
			let recItem = record.load({
				type: CONST_ITEMTYPE[itemType],
				id: id,
				isDynamic: false
			});
			return recItem;
		} catch (error) {
			log.debug('error',error);
		};
	};

	/**
	* Function definition to be triggered before record is loaded.
	*
	* @param {Object} scriptContext
	* @param {Record} scriptContext.newRecord - New record
	* @param {Record} scriptContext.oldRecord - Old record
	* @param {string} scriptContext.type - Trigger type
	* @Since 2015.2
	*/
	function afterSubmit(scriptContext) {
		let recPriceTape = scriptContext.newRecord;

		// This must be outside of the encompassing try block because the catch uses objPriceTapePrefrences['custrecord_gm_price_tape_update_error'].value
		let priceTapeUpdateObj = new Object;

		let objPriceTapePrefrences = NSUtil.getPreferences([
			'custrecord_gm_price_tape_update_tobe_prs',
			'custrecord_gm_price_tape_update_processd',
			'custrecord_gm_price_tape_update_error',
			'custrecord_gm_price_tape_price_update',
			'custrecord_nsts_price_tape_item_location',
			'custrecord_nsts_price_tape_rim_state_cod'
		]);

		try {
			if (scriptContext.type != scriptContext.UserEventType.CREATE &&
				scriptContext.type != scriptContext.UserEventType.COPY &&
				scriptContext.type != scriptContext.UserEventType.EDIT && 
				scriptContext.type != scriptContext.UserEventType.XEDIT) {

				return true;
			}

			let itemPartNum = recPriceTape.getValue('name') || '';
			let itemNewPartNum = recPriceTape.getValue('custrecord_nsps_part_number') || '';
			let itemPartNumId = recPriceTape.getValue('custrecord_nsps_linked_item_name') || 0;
			let itemNewPartNumid = recPriceTape.getValue('custrecord_nsps_linked_part_number') || 0;
			let priceTapeProcessStatus = recPriceTape.getValue('custrecord_nsps_update_status') || 0;
			let itemSupersessionGroupId = '';
			let itemPartNumSubsidiary = 0;
			let itemNewPartNumSubsidiary = 0;

			// v3.0 added dash replacement
			itemPartNum = itemPartNum.replace(/-/g,'');
			itemNewPartNum = itemNewPartNum.replace(/-/g,'');
			log.debug('l','itemPartNum '+itemPartNum+', itemNewPartNum '+itemNewPartNum+', itemPartNumId '+itemPartNumId+', itemNewPartNumid '+itemNewPartNumid);

			log.debug('l','status '+priceTapeProcessStatus+', pref '+objPriceTapePrefrences['custrecord_gm_price_tape_update_tobe_prs'].value);
			if (priceTapeProcessStatus != objPriceTapePrefrences['custrecord_gm_price_tape_update_tobe_prs'].value) {
				log.debug('Status', 'No Price Tape Update Required');
				return true;
			}
			///New fields to map
			let reorderMultiplePriceTape = recPriceTape.getValue('custrecord_nsps_reorder_multiple');
			let minPurchasePriceTape = recPriceTape.getValue('custrecord_nsps_min_purchase');
			let salesDescPriceTape = recPriceTape.getValue('custrecord_nsps_item_description') || '';
			let weigthPriceTape = recPriceTape.getValue('custrecord_nsps_weight_in_pounds') || '';
			let heightPriceTape = recPriceTape.getValue('custrecord_nsps_package_height') || '';
			let lengthPriceTape = recPriceTape.getValue('custrecord_nsps_package_length') || '';
			let widthPriceTape = recPriceTape.getValue('custrecord_nsps_package_width') || '';
			let fyPriceTape = recPriceTape.getValue('custrecord_nsps_first_year') || '';
			let lyPriceTape = recPriceTape.getValue('custrecord_nsps_last_year') || '';
			let sublineCodePriceTape = recPriceTape.getValue('custrecord_nsps_subline_code') || '';
			let newPartNumPriceTape = recPriceTape.getValue('custrecord_nsps_part_number') || '';
			let oeTpcPriceTape = recPriceTape.getValue('custrecord_nsps_oe_tpc') || '';
			let manufacturerPriceTape = recPriceTape.getValue('custrecord_nsps_manufacturer') || '';
			let mpnPriceTape = recPriceTape.getValue('custrecord_nsps_mpn') || '';
			let sizePriceTape = recPriceTape.getValue('custrecord_nsps_actual_size') || '';
			let loadPriceTape = recPriceTape.getValue('custrecord_nsps_load') || '';
			let speedPriceTape = recPriceTape.getValue('custrecord_nsps_speed') || '';
			let loadRangePriceTape = recPriceTape.getValue('custrecord_nsps_load_rng_ply') || '';
			let swPriceTape = recPriceTape.getValue('custrecord_nsps_sw') || '';
			let treadPriceTape = recPriceTape.getValue('custrecord_nsps_tread_depth') || '';
			let fetPriceTape = recPriceTape.getValue('custrecord_nsps_fet') || '';
			let marketingDescPriceTape = recPriceTape.getValue('custrecord_nsps_long_desc') || '';
			let priceTapeCategory = recPriceTape.getValue('custrecord_nsps_price_tape_category') || '';

			log.debug('l','reorderMultiplePriceTape '+reorderMultiplePriceTape+', minPurchasePriceTape '+minPurchasePriceTape+', salesDescPriceTape '+salesDescPriceTape);
			log.debug('l','weigthPriceTape '+weigthPriceTape+', heightPriceTape '+heightPriceTape+', lengthPriceTape '+lengthPriceTape+', widthPriceTape '+widthPriceTape);
			log.debug('l','fyPriceTape '+fyPriceTape+', lyPriceTape '+lyPriceTape+', sublineCodePriceTape '+sublineCodePriceTape);
			log.debug('l','newPartNumPriceTape '+newPartNumPriceTape+', oeTpcPriceTape '+oeTpcPriceTape+', manufacturerPriceTape '+manufacturerPriceTape);
			log.debug('l','mpnPriceTape '+mpnPriceTape+', sizePriceTape '+sizePriceTape+', loadPriceTape '+loadPriceTape+', speedPriceTape '+speedPriceTape);
			log.debug('l','loadRangePriceTape '+loadRangePriceTape+', swPriceTape '+swPriceTape+', treadPriceTape '+treadPriceTape);
			log.debug('l','fetPriceTape '+fetPriceTape+', marketingDescPriceTape '+marketingDescPriceTape+', priceTapeCategory '+priceTapeCategory);
			///End New Fields to Map
		
			if (isEmpty(itemPartNumId) || itemPartNumId == 0) {
				try {
					let objPartNumberItemRecord = record.create({
						type: record.Type.INVENTORY_ITEM,
						isDynamic: true
					});
					log.debug('item','no itemPartNumId, create new item itemid '+itemPartNum);
					objPartNumberItemRecord.setValue({
						fieldId: 'itemid',
						value: itemPartNum
					});

					//v4.0 start ssaxena

					objPartNumberItemRecord.setValue({
						fieldId: 'taxschedule',
						value: 2
					});

					objPartNumberItemRecord.setValue({
						fieldId: 'costestimatetype',
						value: 'ITEMDEFINED'
					});

					objPartNumberItemRecord.setValue({
						fieldId: 'offersupport',
						value: true
					});

					objPartNumberItemRecord.setValue({
						fieldId: 'matchbilltoreceipt',
						value: true
					});

					objPartNumberItemRecord.setValue({
						fieldId: 'usebins',
						value: true
					});

					/*
					objPartNumberItemRecord.setValue({
						fieldId: 'displayname',
						value: recPriceTape.getValue('custrecord_nsps_item_description') || ''
					});

					objPartNumberItemRecord.setValue({
						fieldId: 'vendorname',
						value: recPriceTape.getValue('custrecord_nsps_item_description') || ''
					});
					*/

					//v4.0 end ssaxena

					objPartNumberItemRecord.setValue({
						fieldId: 'externalid',
						value: itemPartNum
					});

					objPartNumberItemRecord.setValue('reordermultiple', reorderMultiplePriceTape);

					objPartNumberItemRecord.setValue('custitem_nsps_min_purchase', minPurchasePriceTape);

					switch (priceTapeCategory) {
						case '1':
							// code for GM - Full
							log.debug('in 1');
							objPartNumberItemRecord.setValue('salesdescription', salesDescPriceTape);
							objPartNumberItemRecord.setValue('weight', weigthPriceTape);
							objPartNumberItemRecord.setValue('custitem_package_height', heightPriceTape);
							objPartNumberItemRecord.setValue('custitem_package_length', lengthPriceTape);
							objPartNumberItemRecord.setValue('custitem_package_width', widthPriceTape);
							objPartNumberItemRecord.setValue('custitem_first_year', fyPriceTape);
							objPartNumberItemRecord.setValue('custitem_last_year', lyPriceTape);
							objPartNumberItemRecord.setValue('custitem_subline_code', sublineCodePriceTape);
							objPartNumberItemRecord.setValue('subsidiary', 2);
							objPartNumberItemRecord.setValue('custitem_8q_gm', true);
							objPartNumberItemRecord.setValue('department', 6);

							// Source code id if subline is B then set as 501 IBP Products
							if(sublineCodePriceTape == 2) {
								objPartNumberItemRecord.setValue('custitem_nsps_source', 101);
							}
							itemPartNumSubsidiary = 2;

							break;
						case '2':
							// code for GM - Tires
							objPartNumberItemRecord.setValue('custitem_new_gm_part_number', newPartNumPriceTape);
							objPartNumberItemRecord.setValue('custitem_oetpc', oeTpcPriceTape);
							objPartNumberItemRecord.setValue('manufacturer', manufacturerPriceTape);
							objPartNumberItemRecord.setValue('mpn', mpnPriceTape);
							objPartNumberItemRecord.setValue('salesdescription', manufacturerPriceTape + '-' + salesDescPriceTape + '-' + mpnPriceTape + '-' + sizePriceTape);
							objPartNumberItemRecord.setValue('custitem_actual_size', sizePriceTape);
							objPartNumberItemRecord.setValue('custitem_load', loadPriceTape);
							objPartNumberItemRecord.setValue('custitem_speed', speedPriceTape);
							objPartNumberItemRecord.setValue('custitem_loadrangeplyfield', loadRangePriceTape);
							objPartNumberItemRecord.setValue('custitem_swfield', swPriceTape);
							objPartNumberItemRecord.setValue('custitem_tread_depth', treadPriceTape);
							objPartNumberItemRecord.setValue('custitem_fet', fetPriceTape);
							objPartNumberItemRecord.setValue('subsidiary', 2);
							objPartNumberItemRecord.setValue('custitem_8q_gm', true);
							objPartNumberItemRecord.setValue('department', 6);

							// Source code id for 515 TIRES
							objPartNumberItemRecord.setValue('custitem_nsps_source', 103);

							itemPartNumSubsidiary = 2;

							break;
						case '3': 
							// code for Ford - Performance
							objPartNumberItemRecord.setValue('salesdescription', salesDescPriceTape);
							objPartNumberItemRecord.setValue('custitem_nsps_marketing_desc', marketingDescPriceTape);
							objPartNumberItemRecord.setValue('weight', weigthPriceTape);
							objPartNumberItemRecord.setValue('custitem_package_height', heightPriceTape);
							objPartNumberItemRecord.setValue('custitem_package_length', lengthPriceTape);
							objPartNumberItemRecord.setValue('custitem_package_width', widthPriceTape);
							objPartNumberItemRecord.setValue('subsidiary', 3);
							objPartNumberItemRecord.setValue('custitem_8q_ford', true);
							objPartNumberItemRecord.setValue('department', 5);

							// Source code id for 620 FORD PERFROMANCE
							objPartNumberItemRecord.setValue('custitem_nsps_source', 108);

							itemPartNumSubsidiary = 3;

							break;
						case '4':
							//code for Ford - Full
							//objPartNumberItemRecord.setValue('custitem_new_gm_part_number', newPartNumPriceTape);
							objPartNumberItemRecord.setValue('weight', weigthPriceTape);
							objPartNumberItemRecord.setValue('salesdescription', salesDescPriceTape);
							objPartNumberItemRecord.setValue('subsidiary', 3);
							objPartNumberItemRecord.setValue('custitem_8q_ford', true);
							objPartNumberItemRecord.setValue('department', 5);

							itemPartNumSubsidiary = 3

							break;	
					}

					objPartNumberItemRecord.setValue({
						fieldId: 'custitem_nsps_price_update_option',
						value: objPriceTapePrefrences['custrecord_gm_price_tape_price_update'].value || 0
					});

					itemPartNumId = objPartNumberItemRecord.save();

					if (itemPartNumId) {
						record.submitFields({
							type: record.Type.INVENTORY_ITEM,
							id: itemPartNumId,
							values:{
								'custitem_item_supersession_grp_id' : itemPartNumId
							}
						});

						itemSupersessionGroupId = itemPartNumId;

						let locationSearchObj = search.create({
							type: "location",
							filters: [
								{name: "subsidiary", operator: "anyof",values: [itemPartNumSubsidiary]},
								{name: "isinactive", operator: "is", values: ["F"]}
							],
							columns: [{name: "name", sort: search.Sort.ASC}]
						});
						
						let locResults = getAllResults(locationSearchObj);

						for ( p = 0; p < locResults.length; p++) {
							let recLocationConfig = record.create({
								type: record.Type.ITEM_LOCATION_CONFIGURATION,
								isDynamic: true
							});
						
							recLocationConfig.setValue({
								fieldId: 'subsidiary',
								value: itemPartNumSubsidiary
							});

							recLocationConfig.setValue({
								fieldId: 'item',
								value: itemPartNumId
							});

							recLocationConfig.setValue({
								fieldId: 'location',
								value: locResults[p].id
							});

							let recLocationConfigId = recLocationConfig.save();
							log.debug('item loc config','created ID: '+recLocationConfigId);
						}
					}
				} catch (err) {
					if (err.name != 'DUP_ITEM') {

						log.error('Price Tape '+recPriceTape.id, 'No itemPartNumId, Create New Item, Error : ' + err.message);

						record.submitFields({
							type: 'customrecord_nsps_price_tape',
							id: recPriceTape.id,
							values:{
								'custrecord_nsps_update_status' : objPriceTapePrefrences['custrecord_gm_price_tape_update_error'].value,
								'custrecord_8q_price_tape_error' : 'No itemPartNumId, Create New Item and Item Location Configuration error: '+err.message
							}
						});
					} else {
						let itemSearchObj = search.create({
							type: "item",
							filters: [{name: "name", operator: "is", values: [itemPartNum]}],
							columns: [{name: "custitem_item_supersession_grp_id"}]
						});

						let itemResultPartNumber = getAllResults(itemSearchObj);
						log.debug('Duplicate','Creating new item - it is a duplicate, load item ID '+itemResultPartNumber[0].id);

						if (!isEmpty(itemResultPartNumber[0].id)) {

							itemPartNumId = itemResultPartNumber[0].id;

							let objPartNumberItemRecord = loadItem(itemPartNumId);
							log.debug('load item','After trying to create, but duplicate, load id '+itemPartNumId);

							let itemPartNumSubsidiary = objPartNumberItemRecord.getValue('subsidiary')[0];
							log.debug('subsidiary','Item Subsidiary [0] '+objPartNumberItemRecord.getValue('subsidiary')[0]);

							objPartNumberItemRecord.setValue('reordermultiple', reorderMultiplePriceTape);

							objPartNumberItemRecord.setValue('custitem_nsps_min_purchase', minPurchasePriceTape);

							switch (priceTapeCategory) {
								case '1':
									// code for GM Full
									log.debug('in 1');
									objPartNumberItemRecord.setValue('salesdescription', salesDescPriceTape);
									objPartNumberItemRecord.setValue('weight', weigthPriceTape);
									objPartNumberItemRecord.setValue('custitem_package_height', heightPriceTape);
									objPartNumberItemRecord.setValue('custitem_package_length', lengthPriceTape);
									objPartNumberItemRecord.setValue('custitem_package_width', widthPriceTape);
									objPartNumberItemRecord.setValue('custitem_first_year', fyPriceTape);
									objPartNumberItemRecord.setValue('custitem_last_year', lyPriceTape);
									objPartNumberItemRecord.setValue('custitem_subline_code', sublineCodePriceTape);
									objPartNumberItemRecord.setValue('subsidiary', 2);
									// Source code id if subline is B then set as 501 IBP Products
									if(sublineCodePriceTape == 2) {
										objPartNumberItemRecord.setValue('custitem_nsps_source', 101);
									}

									itemPartNumSubsidiary = 2;

									break;
								case '2':
									// code for GM Tire
									objPartNumberItemRecord.setValue('custitem_new_gm_part_number', newPartNumPriceTape);
									objPartNumberItemRecord.setValue('custitem_oetpc', oeTpcPriceTape);
									objPartNumberItemRecord.setValue('manufacturer', manufacturerPriceTape);
									objPartNumberItemRecord.setValue('mpn', mpnPriceTape);
									objPartNumberItemRecord.setValue('salesdescription', manufacturerPriceTape + '-' + salesDescPriceTape + '-' + mpnPriceTape + '-' + sizePriceTape);
									objPartNumberItemRecord.setValue('custitem_actual_size', sizePriceTape);
									objPartNumberItemRecord.setValue('custitem_load', loadPriceTape);
									objPartNumberItemRecord.setValue('custitem_speed', speedPriceTape);
									objPartNumberItemRecord.setValue('custitem_loadrangeplyfield', loadRangePriceTape);
									objPartNumberItemRecord.setValue('custitem_swfield', swPriceTape);
									objPartNumberItemRecord.setValue('custitem_tread_depth', treadPriceTape);
									objPartNumberItemRecord.setValue('custitem_fet', fetPriceTape);
									objPartNumberItemRecord.setValue('subsidiary', 2);
									// Source code id for 515 TIRES
									objPartNumberItemRecord.setValue('custitem_nsps_source', 103);

									itemPartNumSubsidiary = 2;

									break;
								case '3': 
									// code for Ford Performance
									objPartNumberItemRecord.setValue('salesdescription', salesDescPriceTape);
									objPartNumberItemRecord.setValue('custitem_nsps_marketing_desc', marketingDescPriceTape);
									objPartNumberItemRecord.setValue('weight', weigthPriceTape);
									objPartNumberItemRecord.setValue('custitem_package_height', heightPriceTape);
									objPartNumberItemRecord.setValue('custitem_package_length', lengthPriceTape);
									objPartNumberItemRecord.setValue('custitem_package_width', widthPriceTape);
									objPartNumberItemRecord.setValue('subsidiary', 3);
									// Source code id for 620 FORD PERFROMANCE
									objPartNumberItemRecord.setValue('custitem_nsps_source', 108);

									itemPartNumSubsidiary = 3

									break;
								case '4':
									//code for Ford Full
									//objPartNumberItemRecord.setValue('custitem_new_gm_part_number', newPartNumPriceTape);
									objPartNumberItemRecord.setValue('weight', weigthPriceTape);
									objPartNumberItemRecord.setValue('salesdescription', salesDescPriceTape);
									objPartNumberItemRecord.setValue('subsidiary', 3);

									itemPartNumSubsidiary = 3;

								break;	
							}

							if (!isEmpty(itemResultPartNumber[0].getValue('custitem_item_supersession_grp_id'))) {
								itemSupersessionGroupId = itemResultPartNumber[0].getValue('custitem_item_supersession_grp_id');
							} else {

								objPartNumberItemRecord.setValue({
									fieldId: 'custitem_item_supersession_grp_id',
									value: itemResultPartNumber[0].id
								});

								itemSupersessionGroupId = itemResultPartNumber[0].id;
							}

							try {
								itemPartNumId = objPartNumberItemRecord.save();
							} catch (err) {
								record.submitFields({
									type: 'customrecord_nsps_price_tape',
									id: recPriceTape.id,
									values:{
										'custrecord_nsps_update_status' : objPriceTapePrefrences['custrecord_gm_price_tape_update_error'].value,
										'custrecord_8q_price_tape_error' : 'Save Existing Item error: '+err.message
									}
								});
								return true;
							}

							log.debug('Status', 'Part Number Updated item:' + itemPartNumId);

							if (!isEmpty(objPriceTapePrefrences['custrecord_nsts_price_tape_item_location'].value)) {

								let itemLocConfigSearch = search.load({
									id: objPriceTapePrefrences['custrecord_nsts_price_tape_item_location'].value
								});

								let itemFilter = search.createFilter({
									name: 'item',
									operator: search.Operator.ANYOF,
									values: itemPartNumId
								});

								itemLocConfigSearch.filters.push(itemFilter);

								let itemLocConfigSearchResults = getAllResults(itemLocConfigSearch);

								if(isEmpty(itemLocConfigSearchResults)) {

									let locationSearchObj = search.create({
										type: "location",
										filters: [
											{name: "subsidiary", operator: "anyof", values: [itemPartNumSubsidiary]},
											{name: "isinactive", operator: "is", values: ["F"]}
										],
										columns: [{name: "name",sort: search.Sort.ASC}]
									});
									
									let locResults = getAllResults(locationSearchObj);

									for (p = 0; p < locResults.length; p++) {
										let recLocationConfig = record.create({
											type: record.Type.ITEM_LOCATION_CONFIGURATION,
											isDynamic: true
										});
									
										recLocationConfig.setValue({
											fieldId: 'subsidiary',
											value: itemPartNumSubsidiary
										});

										recLocationConfig.setValue({
											fieldId: 'item',
											value: itemPartNumId
										});

										recLocationConfig.setValue({
											fieldId: 'location',
											value: locResults[p].id
										});

										recLocationConfig.setValue({
											fieldId: 'custrecord_hag_rim_state_code',
											value: objPriceTapePrefrences['custrecord_nsts_price_tape_rim_state_cod'].value
										});

										recLocationConfig.save();
									}
								}
							}
						}
					}
				}
			} else {
				let objPartNumberItemRecord = loadItem(itemPartNumId);
				log.debug('load item','existing item id '+itemPartNumId);

				/*
				objPartNumberItemRecord.setValue({
					fieldId: 'displayname',
					value: recPriceTape.getValue('custrecord_nsps_item_description') || ''
				});

				objPartNumberItemRecord.setValue({
					fieldId: 'vendorname',
					value: recPriceTape.getValue('custrecord_nsps_item_description') || ''
				});
				*/

				objPartNumberItemRecord.setValue('reordermultiple', reorderMultiplePriceTape);

				objPartNumberItemRecord.setValue('custitem_nsps_min_purchase', minPurchasePriceTape);

				switch (priceTapeCategory) {
					case '1':
						// code for GM Full
						log.debug('in 1');
						objPartNumberItemRecord.setValue('salesdescription', salesDescPriceTape);
						objPartNumberItemRecord.setValue('weight', weigthPriceTape);
						objPartNumberItemRecord.setValue('custitem_package_height', heightPriceTape);
						objPartNumberItemRecord.setValue('custitem_package_length', lengthPriceTape);
						objPartNumberItemRecord.setValue('custitem_package_width', widthPriceTape);
						objPartNumberItemRecord.setValue('custitem_first_year', fyPriceTape);
						objPartNumberItemRecord.setValue('custitem_last_year', lyPriceTape);
						objPartNumberItemRecord.setValue('custitem_subline_code', sublineCodePriceTape);
						objPartNumberItemRecord.setValue('subsidiary', 2);
							// Source code id if subline is B then set as 501 IBP Products
						if(sublineCodePriceTape == 2) {
							objPartNumberItemRecord.setValue('custitem_nsps_source', 101);
						}

						itemPartNumSubsidiary = 2;

						break;
					case '2':
						// code for GM Tire
						objPartNumberItemRecord.setValue('custitem_new_gm_part_number', newPartNumPriceTape);
						objPartNumberItemRecord.setValue('custitem_oetpc', oeTpcPriceTape);
						objPartNumberItemRecord.setValue('manufacturer', manufacturerPriceTape);
						objPartNumberItemRecord.setValue('mpn', mpnPriceTape);
						objPartNumberItemRecord.setValue('salesdescription', manufacturerPriceTape + '-' + salesDescPriceTape + '-' + mpnPriceTape + '-' + sizePriceTape);
						objPartNumberItemRecord.setValue('custitem_actual_size', sizePriceTape);
						objPartNumberItemRecord.setValue('custitem_load', loadPriceTape);
						objPartNumberItemRecord.setValue('custitem_speed', speedPriceTape);
						objPartNumberItemRecord.setValue('custitem_loadrangeplyfield', loadRangePriceTape);
						objPartNumberItemRecord.setValue('custitem_swfield', swPriceTape);
						objPartNumberItemRecord.setValue('custitem_tread_depth', treadPriceTape);
						objPartNumberItemRecord.setValue('custitem_fet', fetPriceTape);
						objPartNumberItemRecord.setValue('subsidiary', 2);
						// Source code id for 515 TIRES
						objPartNumberItemRecord.setValue('custitem_nsps_source', 103);

						itemPartNumSubsidiary = 2;

						break;
					case '3': 
						// code for Ford Performance
						objPartNumberItemRecord.setValue('salesdescription', salesDescPriceTape);
						objPartNumberItemRecord.setValue('custitem_nsps_marketing_desc', marketingDescPriceTape);
						objPartNumberItemRecord.setValue('weight', weigthPriceTape);
						objPartNumberItemRecord.setValue('custitem_package_height', heightPriceTape);
						objPartNumberItemRecord.setValue('custitem_package_length', lengthPriceTape);
						objPartNumberItemRecord.setValue('custitem_package_width', widthPriceTape);
						objPartNumberItemRecord.setValue('subsidiary', 3);
						// Source code id for 620 FORD PERFROMANCE
						objPartNumberItemRecord.setValue('custitem_nsps_source', 108);

						itemPartNumSubsidiary = 3;

						break;
					case '4':
						//code for Ford Full
						//objPartNumberItemRecord.setValue('custitem_new_gm_part_number', newPartNumPriceTape);
						objPartNumberItemRecord.setValue('weight', weigthPriceTape);
						objPartNumberItemRecord.setValue('salesdescription', salesDescPriceTape);
						objPartNumberItemRecord.setValue('subsidiary', 3);

						itemPartNumSubsidiary = 3;

						break;	
				}

				try {
					itemPartNumId = objPartNumberItemRecord.save();
					log.debug('Status', 'Part Number Updated item:' + itemPartNumId);
				} catch (err) {
					log.error('Save Item id '+recPriceTape.id,'Error '+err.message);
					record.submitFields({
						type: 'customrecord_nsps_price_tape',
						id: recPriceTape.id,
						values:{
							'custrecord_nsps_update_status' : objPriceTapePrefrences['custrecord_gm_price_tape_update_error'].value,
							'custrecord_8q_price_tape_error' : 'Save Existing Item error: '+err.message
						}
					});
					return true;
				}

				if (!isEmpty(objPriceTapePrefrences['custrecord_nsts_price_tape_item_location'].value)) {

					let itemLocConfigSearch = search.load({
						id: objPriceTapePrefrences['custrecord_nsts_price_tape_item_location'].value
					});

					// search has no criteria, results: Name, Item, RIM State Code
					let itemFilter = search.createFilter({
						name: 'item',
						operator: search.Operator.ANYOF,
						values: itemPartNumId
					});

					itemLocConfigSearch.filters.push(itemFilter);

					let itemLocConfigSearchResults = getAllResults(itemLocConfigSearch);

					if(isEmpty(itemLocConfigSearchResults)) {
						log.debug('item loc config','no location search results itemPartNumId '+itemPartNumId);
						let locationSearchObj = search.create({
							type: "location",
							filters: [
								{name: "subsidiary", operator: "anyof", values: [itemPartNumSubsidiary]},
								{name: "isinactive", operator: "is",values: ["F"]}
							],
							columns: [{name: "name",sort: search.Sort.ASC}]
						});
						
						let locResults = getAllResults(locationSearchObj);

						for (p = 0; p < locResults.length; p++) {
							let recLocationConfig = record.create({
								type: record.Type.ITEM_LOCATION_CONFIGURATION,
								isDynamic: true
							});
						
							recLocationConfig.setValue({
								fieldId: 'subsidiary',
								value: itemPartNumSubsidiary
							});

							recLocationConfig.setValue({
								fieldId: 'item',
								value: itemPartNumId
							});

							recLocationConfig.setValue({
								fieldId: 'location',
								value: locResults[p].id
							});

							recLocationConfig.setValue({
								fieldId: 'custrecord_hag_rim_state_code',
								value: objPriceTapePrefrences['custrecord_nsts_price_tape_rim_state_cod'].value
							});

							let recLocationConfigId = recLocationConfig.save();
							log.debug('loc config','created ID: '+recLocationConfigId);
						}
					}
				}
			}
			
			if (isEmpty(itemNewPartNum) || itemNewPartNum == 'RESALE' || itemNewPartNum == 'DISCON') {
				log.debug('Status', 'New Part Number Blank | RESALE | DISCON, itemNewPartNum '+itemNewPartNum);
				return true;
			}
			let itemPartNumberLookup = search.lookupFields({
				type: record.Type.INVENTORY_ITEM,
				id: itemPartNumId,
				columns: ['custitem_item_supersession_grp_id']
			});

			if (isEmpty(itemPartNumberLookup['custitem_item_supersession_grp_id'])) {
				record.submitFields({
					type: record.Type.INVENTORY_ITEM,
					id: itemPartNumId,
					values:{
						'custitem_item_supersession_grp_id' : itemPartNumId
					}
				});
				itemSupersessionGroupId = itemPartNumId;
			} else {
				itemSupersessionGroupId = itemPartNumberLookup['custitem_item_supersession_grp_id'];
			}
			log.debug('supersession','SS groupID  '+itemSupersessionGroupId+', itemNewPartNumid '+itemNewPartNumid);

			if (isEmpty(itemNewPartNumid) || itemNewPartNumid == 0) {
				try {
					let itemNewPartNumberRec = record.copy({
						type: 'inventoryitem',
						id: itemPartNumId,
						isDynamic: true
					});
					log.debug('copy item','copy ID: '+itemPartNumId);
					itemNewPartNumberRec.setValue('itemid', itemNewPartNum);

					itemNewPartNumberRec.setValue('custitem_item_supersession_grp_id', itemSupersessionGroupId);

					//v4.0 start ssaxena
					itemNewPartNumberRec.setValue({
						fieldId: 'taxschedule',
						value: 2
					});

					itemNewPartNumberRec.setValue({
						fieldId: 'costestimatetype',
						value: 'ITEMDEFINED'
					});

					itemNewPartNumberRec.setValue({
						fieldId: 'offersupport',
						value: true
					});

					itemNewPartNumberRec.setValue({
						fieldId: 'matchbilltoreceipt',
						value: true
					});

					itemNewPartNumberRec.setValue({
						fieldId: 'usebins',
						value: true
					});
					//v4.0 end ssaxena

					itemNewPartNumid = itemNewPartNumberRec.save();

					log.debug('Status', 'New part Number Created Item:' + itemNewPartNumid);

					if (!isEmpty(objPriceTapePrefrences['custrecord_nsts_price_tape_item_location'].value)) {

						let itemLocConfigSearch = search.load({
							id: objPriceTapePrefrences['custrecord_nsts_price_tape_item_location'].value
						});

						let itemFilter = search.createFilter({
							name: 'item',
							operator: search.Operator.ANYOF,
							values: itemNewPartNumid
						});

						itemLocConfigSearch.filters.push(itemFilter);

						let itemLocConfigSearchResults = getAllResults(itemLocConfigSearch);

						if(isEmpty(itemLocConfigSearchResults)) {

							let locationSearchObj = search.create({
								type: "location",
								filters: [
									{name: "subsidiary", operator: "anyof", values: [itemPartNumSubsidiary]},
									{name: "isinactive",operator: "is", values: ["F"]}
								],
								columns: [{name: "name",sort: search.Sort.ASC}]
							});
							
							let locResults = getAllResults(locationSearchObj);

							for (p=0;p<locResults.length;p++) {
								let recLocationConfig = record.create({
									type: record.Type.ITEM_LOCATION_CONFIGURATION,
									isDynamic: true
								});
							
								recLocationConfig.setValue({
									fieldId: 'subsidiary',
									value: itemPartNumSubsidiary
								});

								recLocationConfig.setValue({
									fieldId: 'item',
									value: itemNewPartNumid
								});

								recLocationConfig.setValue({
									fieldId: 'location',
									value: locResults[p].id
								});

								recLocationConfig.setValue({
									fieldId: 'custrecord_hag_rim_state_code',
									value: objPriceTapePrefrences['custrecord_nsts_price_tape_rim_state_cod'].value
								});

								recLocationConfig.save();
							}
						}
					}

					record.submitFields({
						type: record.Type.INVENTORY_ITEM,
						id: itemPartNumId,
						values:{
							'custitem_nsts_superseded_item' : true,
							'custitem_nsts_superseding_item' : itemNewPartNumid
						}
					});
				} catch (err) {

					if (err.name != 'DUP_ITEM') {

						log.error('ID '+recPriceTape.id, 'Error Creating New Part Number : ' + err.message);

						record.submitFields({
							type: 'customrecord_nsps_price_tape',
							id: recPriceTape.id,
							values:{
								'custrecord_nsps_update_status' : objPriceTapePrefrences['custrecord_gm_price_tape_update_error'].value,
								'custrecord_8q_price_tape_error' : 'Copy Existing Item error: '+err.message
							}
						});
						return true;
					} else {
						let itemSearchObj = search.create({
							type: "item",
							filters: [{name: "name", operator: "is", values: [itemNewPartNum]}],
							columns: [{name: "custitem_item_supersession_grp_id"}]
						});

						let itemResultNewPartNumber = getAllResults(itemSearchObj);

						if (!isEmpty(itemResultNewPartNumber[0].id)) {

							itemNewPartNumid = itemResultNewPartNumber[0].id;

							if (!isEmpty(objPriceTapePrefrences['custrecord_nsts_price_tape_item_location'].value)) {

								let itemLocConfigSearch = search.load({
									id: objPriceTapePrefrences['custrecord_nsts_price_tape_item_location'].value
								});

								let itemFilter = search.createFilter({
									name: 'item',
									operator: search.Operator.ANYOF,
									values: itemNewPartNumid
								});

								itemLocConfigSearch.filters.push(itemFilter);

								let itemLocConfigSearchResults = getAllResults(itemLocConfigSearch);

								if(isEmpty(itemLocConfigSearchResults)) {

									let locationSearchObj = search.create({
										type: "location",
										filters:
										[
										 ["subsidiary","anyof",itemPartNumSubsidiary],
										 "AND", 
										 ["isinactive","is","F"]
										],
										columns:
										[
										 search.createColumn({
											name: "name",
											sort: search.Sort.ASC,
											label: "Name"
										 })
										]
									});
									
									let locResults = getAllResults(locationSearchObj);

									for (p = 0; p < locResults.length; p++) {
										let recLocationConfig = record.create({
											type: record.Type.ITEM_LOCATION_CONFIGURATION,
											isDynamic: true
										});
									
										recLocationConfig.setValue({
											fieldId: 'subsidiary',
											value: itemPartNumSubsidiary
										});

										recLocationConfig.setValue({
											fieldId: 'item',
											value: itemNewPartNumid
										});

										recLocationConfig.setValue({
											fieldId: 'location',
											value: locResults[p].id
										});

										recLocationConfig.setValue({
											fieldId: 'custrecord_hag_rim_state_code',
											value: objPriceTapePrefrences['custrecord_nsts_price_tape_rim_state_cod'].value
										});

										recLocationConfig.save();
									}
								}
							}

							record.submitFields({
								type: record.Type.INVENTORY_ITEM,
								id: itemNewPartNumid,
								values:{
									'custitem_item_supersession_grp_id' :  itemSupersessionGroupId
								}
							});

							record.submitFields({
								type: record.Type.INVENTORY_ITEM,
								id: itemPartNumId,
								values:{
									'custitem_nsts_superseded_item' : true,
									'custitem_nsts_superseding_item' : itemNewPartNumid
								}
							});
						}
					}
				}
			} else {
				try {
					let objNewPartNumberItemRecord = loadItem(itemNewPartNumid);
					log.debug('l','load item id '+itemNewPartNumid);
					/*
					objNewPartNumberItemRecord.setValue({
						fieldId: 'displayname',
						value: recPriceTape.getValue('custrecord_nsps_item_description') || ''
					});

					objNewPartNumberItemRecord.setValue({
						fieldId: 'vendorname',
						value: recPriceTape.getValue('custrecord_nsps_item_description') || ''
					});
					*/

					objNewPartNumberItemRecord.setValue({
						fieldId: 'custitem_item_supersession_grp_id',
						value: itemSupersessionGroupId
					});

					switch (priceTapeCategory) {
						case '1':
							// code for GM Full
							objNewPartNumberItemRecord.setValue('subsidiary', 2);
							// Source code id if subline is B then set as 501 IBP Products
							if(sublineCodePriceTape == 2) {
								objNewPartNumberItemRecord.setValue('custitem_nsps_source', 101);
							}
							
							itemNewPartNumSubsidiary = 2;

							break;
						case '2':
							// code for GM Tire
							objNewPartNumberItemRecord.setValue('subsidiary', 2);
							// Source code id for 515 TIRES
							objNewPartNumberItemRecord.setValue('custitem_nsps_source', 103);

							itemNewPartNumSubsidiary = 2;

							break;
						case '3': 
							// code for Ford Performance
							objNewPartNumberItemRecord.setValue('subsidiary', 3);
							// Source code id for 620 FORD PERFROMANCE
							objNewPartNumberItemRecord.setValue('custitem_nsps_source', 108);

							itemNewPartNumSubsidiary = 3;

							break;
						case '4':
							//code for Ford Full
							objNewPartNumberItemRecord.setValue('subsidiary', 3);

							itemNewPartNumSubsidiary = 3;

							break;	
					}
				
					try {
						itemNewPartNumid = objNewPartNumberItemRecord.save();
					} catch (err) {
						record.submitFields({
							type: 'customrecord_nsps_price_tape',
							id: recPriceTape.id,
							values:{
								'custrecord_nsps_update_status' : objPriceTapePrefrences['custrecord_gm_price_tape_update_error'].value,
								'custrecord_8q_price_tape_error' : 'Update Existing Item error: '+err.message
							}
						});
						return true;
					}
					
					log.debug('Status', 'New Part Number Updated item:' + itemNewPartNumid);

					if (!isEmpty(objPriceTapePrefrences['custrecord_nsts_price_tape_item_location'].value)) {

						let itemLocConfigSearch = search.load({
							id: objPriceTapePrefrences['custrecord_nsts_price_tape_item_location'].value
						});

						let itemFilter = search.createFilter({
							name: 'item',
							operator: search.Operator.ANYOF,
							values: itemNewPartNumid
						});

						itemLocConfigSearch.filters.push(itemFilter);

						let itemLocConfigSearchResults = getAllResults(itemLocConfigSearch);

						if(isEmpty(itemLocConfigSearchResults)) {
							log.debug('item loc config','itemLocConfig search empty ');
							let locationSearchObj = search.create({
								type: "location",
								filters: [
									{name: "subsidiary", operator: "anyof", values: [itemNewPartNumSubsidiary]},
									{name: "isinactive", operator: "is",values: ["F"]}
								],
								columns: [{name: "name",sort: search.Sort.ASC}]
							});
							
							let locResults = getAllResults(locationSearchObj);

							for (p = 0; p < locResults.length; p++) {
								let recLocationConfig = record.create({
									type: record.Type.ITEM_LOCATION_CONFIGURATION,
									isDynamic: true
								});

								recLocationConfig.setValue({
									fieldId: 'subsidiary',
									value: itemNewPartNumSubsidiary
								});

								recLocationConfig.setValue({
									fieldId: 'item',
									value: itemNewPartNumid
								});

								recLocationConfig.setValue({
									fieldId: 'location',
									value: locResults[p].id
								});

								recLocationConfig.setValue({
									fieldId: 'custrecord_hag_rim_state_code',
									value: objPriceTapePrefrences['custrecord_nsts_price_tape_rim_state_cod'].value
								});

								recLocationConfig.save();
							}
						}
					}
				} catch (err) {
					log.error('Save Item ID '+recPriceTape.id,'Load and Save Existing Item and Location Configuration '+err.message);
					record.submitFields({
						type: 'customrecord_nsps_price_tape',
						id: recPriceTape.id,
						values:{
							'custrecord_nsps_update_status' : objPriceTapePrefrences['custrecord_gm_price_tape_update_error'].value,
							'custrecord_8q_price_tape_error' : 'Load and Save Existing Item and Location Configuration error: '+err.message
						}
					});
				}
			}

			priceTapeUpdateObj = __assign({custrecord_nsps_update_status : objPriceTapePrefrences['custrecord_gm_price_tape_update_processd'].value}, priceTapeUpdateObj);

			if (itemPartNumId > 0) {
				priceTapeUpdateObj = __assign({custrecord_nsps_linked_item_name : itemPartNumId}, priceTapeUpdateObj);
			}

			if (itemNewPartNumid > 0) {
				priceTapeUpdateObj = __assign({custrecord_nsps_linked_part_number : itemNewPartNumid}, priceTapeUpdateObj);
			}

			record.submitFields({
				type: 'customrecord_nsps_price_tape',
				id: recPriceTape.id,
				values:priceTapeUpdateObj
			});
		} catch (err) {
			log.error('afterSubmit error ID '+recPriceTape.id, err);

			record.submitFields({
				type: 'customrecord_nsps_price_tape',
				id: recPriceTape.id,
				values:{
					'custrecord_nsps_update_status' : objPriceTapePrefrences['custrecord_gm_price_tape_update_error'].value,
					'custrecord_8q_price_tape_error' : 'afterSubmit function error: '+err.message
				}
			});
		}

		return true;
	}

		return {
			afterSubmit: afterSubmit,
		};

})