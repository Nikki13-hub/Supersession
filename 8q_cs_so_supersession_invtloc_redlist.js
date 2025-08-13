/**
 * @NApiVersion 2.1
 * @NScriptType ClientScript
 * @NModuleScope SameAccount
 */
/*
	Author : Fred McIntyre, 8Quanta fred@8quanta.com
	Created Date : 1/9/2024
	Purpose : Add items to SO when there are older items, from only Customer Fulfillment Location
*/
define(['N/search','N/ui/dialog','N/runtime'],
/**
 * @param {search} search
 */
function(search,dialog,runtime) {

	let locations = {
		'FORD':{
			'Atlanta Warehouse':['Atlanta Warehouse','Memphis Warehouse','Dallas Warehouse','Houston Warehouse','Phoenix Warehouse','Rancho Warehouse'],
			'Memphis Warehouse':['Memphis Warehouse','Atlanta Warehouse','Dallas Warehouse','Houston Warehouse','Phoenix Warehouse','Rancho Warehouse'],
			'Dallas Warehouse':['Dallas Warehouse','Houston Warehouse','Memphis Warehouse','Phoenix Warehouse','Rancho Warehouse','Atlanta Warehouse'],
			'Houston Warehouse':['Houston Warehouse','Dallas Warehouse','Memphis Warehouse','Phoenix Warehouse','Rancho Warehouse','Atlanta Warehouse'],
			'Phoenix Warehouse':['Phoenix Warehouse','Rancho Warehouse','Dallas Warehouse','Houston Warehouse','Memphis Warehouse','Atlanta Warehouse'],
			'Rancho Warehouse':['Rancho Warehouse','Phoenix Warehouse','Dallas Warehouse','Houston Warehouse','Memphis Warehouse','Atlanta Warehouse'],
		},
		'GM':{
			'Dallas Warehouse':['Dallas Warehouse','Houston Warehouse','Phoenix Warehouse','Rancho Warehouse'],
			'Houston Warehouse':['Houston Warehouse','Dallas Warehouse','Phoenix Warehouse','Rancho Warehouse'],
			'Phoenix Warehouse':['Phoenix Warehouse','Rancho Warehouse','Dallas Warehouse','Houston Warehouse'],
			'Rancho Warehouse':['Rancho Warehouse','Phoenix Warehouse','Dallas Warehouse','Houston Warehouse']
		}
	};

	let groupIdChecked = {};
	let implementSupersession = false;
	let mode = '';
	let shipTo = '';
		// This is the internal ids for: 1256 GENERAL MOTORS CORP-LPO, 1565 GENERAL MOTORS CORP-HOUSTON LPO
	let redListCommitIds = [1776,2131];
	let entityId = 0;
	let hasLoc = false;
	let fulfillLoc = 0;
	let fulfillLocText = '';
	let roleCenter = '';
	let itemGroupResults = {};

	function pageInit(context) {
		let rec = context.currentRecord;
		mode = context.mode;
		let field = rec.getField({fieldId: 'custbody_8q_fulfillment_f'});
		if (rec.id) {
			entityId = Number(rec.getValue({fieldId: 'entity'}));
			if (!rec.getValue({fieldId: 'custbody_8q_fulfillment_f'})
				&& rec.getValue({fieldId: 'custbody_nsts_send_to_customer'})) {

				let loc = getFulfillmentLoc(rec.getValue({fieldId: 'custbody_nsts_send_to_customer'}),rec);
				rec.setValue({fieldId: 'custbody_8q_fulfillment_f', value: loc});
			}
			shipTo = rec.getValue({fieldId: 'custbody_nsts_send_to_customer'});
		}
		field.isDisabled = true;
		let userObj = runtime.getCurrentUser();
		roleCenter = userObj.roleCenter;
		if (roleCenter === 'CUSTOMER') {
			try {
				let sublistObj = rec.getSublist({
						sublistId: 'item'
				});
				let columnObj = sublistObj.getColumn({
						fieldId: 'inventorylocation'
				});
				columnObj.isDisabled = true;
			} catch (e) {
			}
		}
		return true
	}

	/**
		* Validation function to be executed when field is changed.
		*
		* @param {Object} context
		* @param {Record} context.currentRecord - Current form record
		* @param {string} context.sublistId - Sublist name
		* @param {string} context.fieldId - Field name
		* @param {number} context.line - Line number. Will be undefined if not a sublist or matrix field
		* @param {number} context.columnNum - Line number. Will be undefined if not a matrix field
		*
		* @returns {boolean} Return true if field is valid
		*
		* @since 2015.2
		*/
	function validateField(context) {
		let rec = context.currentRecord;

		if (context.fieldId === 'custbody_nsts_send_to_customer' || context.fieldId === 'entity') {
			let id = (rec.getValue({fieldId: 'custbody_nsts_send_to_customer'}))
				? rec.getValue({fieldId: 'custbody_nsts_send_to_customer'}) : rec.getValue({fieldId: 'entity'});

			let loc = getFulfillmentLoc(id,rec);
			if (loc && loc !== rec.getValue({fieldId: 'custbody_8q_fulfillment_f'})) {

				let lineCount = rec.getLineCount({sublistId: 'item'});
				if (lineCount) {
					let shipTo = (context.fieldId === 'custbody_nsts_send_to_customer') ? 'Ship To ' : '';
					let okay = confirm('This '+shipTo+'Customer has a different Fulfillment Location. All items will be removed.');
					if (okay) {
						for (let i = lineCount - 1; i >= 0 ; i--) {
							rec.removeLine({sublistId: 'item', line: i});
						}
						rec.setValue({fieldId: 'custbody_8q_fulfillment_f', value: loc});
					} else {
						rec.setValue({fieldId: 'custbody_nsts_send_to_customer', value: shipTo});
						return false;
					}
				}
				rec.setValue({fieldId: 'custbody_8q_fulfillment_f', value: loc});
			}
			shipTo = rec.getValue({fieldId: 'custbody_nsts_send_to_customer'});
			return true;
		}

		return true;
	}

	function fieldChanged(context) {
		let rec = context.currentRecord;
		if (context.fieldId === 'entity') {
			entityId = Number(rec.getValue({fieldId: 'entity'}));
			return true;
		}
		if (context.sublistId !== 'item') {
			return true;
		}
		// For some reason, when customer is selected some script sets inventory location
		if (!rec.getCurrentSublistValue({sublistId: context.sublistId, fieldId: 'item'}) ) {
			return true;
		}
		let value = rec.getCurrentSublistValue({sublistId: context.sublistId, fieldId: context.fieldId});
		let rate = rec.getCurrentSublistValue({sublistId: context.sublistId, fieldId: 'rate'});
		let redListCk = rec.getCurrentSublistValue({sublistId: 'item', fieldId: 'custcol_nsps_red_list'});
		let inventoryLocation = Number(rec.getCurrentSublistValue({sublistId: 'item', fieldId: 'inventorylocation'}));

/*
Per Jerry, 8/7/2023, allow Commit to be changed. Just change it to Do Not Commit when item
is first selected.
		// If Red List is checked, Commit must be Do Not Commit
		if (context.fieldId === 'commitinventory'
			&& redListCk
			&& value !==  '3') {

			alert('Red List items may not be Committed.');
			rec.setCurrentSublistValue({sublistId: 'item', fieldId: 'commitinventory', value: '3'});
			return true;
		}
*/
		if (roleCenter === 'CUSTOMER' && context.fieldId === 'inventorylocation') {
			if (inventoryLocation && fulfillLoc && hasLoc && fulfillLoc !== inventoryLocation) {
				dialog.alert({message:'Inventory location must be '+fulfillLocText+'.'});
				rec.setCurrentSublistValue({
					sublistId: 'item',
					fieldId: 'inventorylocation',
					value: fulfillLoc
				});
			}
		}
		if (context.fieldId === 'custcol_nsps_red_list') {
		// Do not change for Red List Commit Customers on NewSuite Customization Preference record, LPO Order / Reimbursement tab
			if (redListCommitIds.indexOf(entityId) == -1) {
				if (redListCk) {
					rec.setCurrentSublistValue({sublistId: 'item', fieldId: 'commitinventory', value: '3'});
				} else {
					rec.setCurrentSublistValue({sublistId: 'item', fieldId: 'commitinventory', value: '1'});
				}
			}
		}

// Per Jerry, 8/7/2023, do not let inventory location be blank
// Wait until rate is set because that is when inventory location is first set
// Otherwise, you get this popup when Customer is selected
//		if (rate && context.fieldId === 'inventorylocation' && !value && rec.getValue({fieldId: 'custbody_8q_fulfillment_f'})) {
//			alert('Inventory Location may not be blank.');
// setting it here seems to cause a loop at times.
//			rec.setCurrentSublistValue({
//				sublistId: 'item',
//				fieldId: 'inventorylocation',
//				value: rec.getValue({fieldId: 'custbody_8q_fulfillment_f'})
//			});
//			return true;
//		}

		if (!inventoryLocation) {
			fulfillLoc = Number(rec.getValue({fieldId: 'custbody_8q_fulfillment_f'}));
			fulfillLocText = rec.getText({fieldId: 'custbody_8q_fulfillment_f'});
			let custForm = rec.getText({fieldId: 'customform'});
			if (custForm.match(/Koncepts/i)) {
				fulfillLoc = 76;
				fulfillLocText = 'Custom Koncepts';
			} else if (custForm.match(/Grills/i)) {
				fulfillLoc = 77;
				fulfillLocText = 'Grills';
			}

			// I have gotten an error "Cannot read properties of null (reading 'getSelectOptions')"
			// I don't understand how inventorylocation could be null!
			let field = rec.getCurrentSublistField({sublistId: 'item', fieldId: 'inventorylocation'});
			if (field) {
				hasLoc = false;
				let opts = field.getSelectOptions();
				for (let i = 0; i < opts.length; i++) {
					if (fulfillLoc && Number(opts[i].value) === fulfillLoc) {
						hasLoc = true;
						break;
					}
				}

				// rate seems to be the last field changed after inventorylocation is updated to blank numerous times.
				if (hasLoc && !implementSupersession && context.fieldId === 'rate' && fulfillLoc) {
					rec.setCurrentSublistValue({
						sublistId: 'item',
						fieldId: 'inventorylocation',
						value: fulfillLoc
					});
				}
			}
		}
		return true;
	}

	/**
		* Validation function to be executed when sublist line is committed.
		*
		* @param {Object} context
		* @param {Record} context.currentRecord - Current form record
		* @param {string} context.sublistId - Sublist name
		*
		* @returns {boolean} Return true if sublist line is valid
		*
		* @since 2015.2
	*/
	function validateLine(context) {
		let rec = context.currentRecord;
		if (rec.getCurrentSublistValue({sublistId: 'item', fieldId: 'item'})) {
			let lineCount = rec.getLineCount({sublistId: 'item'});
			let loc = rec.getCurrentSublistValue({sublistId: 'item', fieldId: 'inventorylocation'});
			let fulfillLoc = Number(rec.getValue({fieldId: 'custbody_8q_fulfillment_f'})) || 0;
			let fulfillLocText = rec.getText({fieldId: 'custbody_8q_fulfillment_f'});
			let custForm = rec.getText({fieldId: 'customform'});
			if (custForm.match(/Koncepts/i)) {
				fulfillLoc = 76;
				fulfillLocText = 'Custom Koncepts';
			} else if (custForm.match(/Grills/i)) {
				fulfillLoc = 77;
				fulfillLocText = 'Grills';
			}

			// I have gotten an error "Cannot read properties of null (reading 'getSelectOptions')"
			// I don't understand how inventorylocation could be null!
			let field = rec.getCurrentSublistField({sublistId: 'item', fieldId: 'inventorylocation'});
			if (field) {
				let opts = field.getSelectOptions();
				let hasLoc = false;
				for (let i = 0; i < opts.length; i++) {
					if (fulfillLoc && Number(opts[i].value) === fulfillLoc) {
						hasLoc = true;
						break;
					}
				}
				// This is for when someone changes Ship To Customer before clicking Add on the first item.
				if (!lineCount) {
					if (hasLoc && loc && loc !== fulfillLoc) {
						rec.setCurrentSublistValue({
							sublistId: 'item',
							fieldId: 'inventorylocation',
							value: fulfillLoc
						});
						// return true;
					}
				}
				if (!loc) {
					if (hasLoc && fulfillLoc) {
						alert('Inventory Location may not be blank.\n'+
							'It has been set to '+fulfillLocText+'.');
						rec.setCurrentSublistValue({
							sublistId: 'item',
							fieldId: 'inventorylocation',
							value: fulfillLoc
						});
					} else {
						alert('Inventory Location may not be blank.');
						return false;
					}
				}
			}
		}
		// supersession follows
		// skip if not LIST_ITEM permission
		let userObj = runtime.getCurrentUser();
		let userPermission = userObj.getPermission({
			name: 'LIST_ITEM'
		});
		if (mode !== 'create' || context.sublistId !== 'item' || userPermission === runtime.Permission.NONE) {
			return true;
		}

		let originalItemId = Number(rec.getCurrentSublistValue({sublistId: 'item',fieldId: 'item'}));

		if (isEmpty(originalItemId)) {
			return true;
		}
		try {

			let qty = rec.getCurrentSublistValue({
				sublistId: 'item',
				fieldId: 'quantity',
			});
			let intLocationId = rec.getCurrentSublistValue({
				sublistId: 'item',
				fieldId: 'inventorylocation'
			});
			if (!intLocationId) {
				intLocationId = rec.getValue({fieldId: 'custbody_8q_fulfillment_f'});
			}
			if (isEmpty(qty) || isEmpty(intLocationId)) {
				return true;
			}

			let itemData = search.lookupFields({
				type: 'item',
				id: originalItemId,
				columns: [
					'custitem_nsps_exclude_item_supersessin',
					'custitem_item_supersession_grp_id',
					'custitem_8q_gm',
					'custitem_8q_ford'
					]
			});

			let groupId = itemData.custitem_item_supersession_grp_id;
			if (isEmpty(groupId) || groupIdChecked[groupId]) {
				return true;
			}
			groupIdChecked[groupId] = true;

			let exclude = itemData.custitem_nsps_exclude_item_supersessin;
			let gmFord = (itemData.custitem_8q_gm) ? 'GM' : (itemData.custitem_8q_ford) ? 'FORD' : '';
			if (exclude || isEmpty(gmFord)) {
				return true;
			}

			let intLocationName = rec.getCurrentSublistText({
				sublistId: 'item',
				fieldId: 'inventorylocation'
			});

			let itemName = rec.getCurrentSublistText({
				sublistId: 'item',
				fieldId: 'item',
			});

			// Want to include all locations
			let getAllLocations = true;
			itemGroupResults = getItemGroupResults(groupId,gmFord,intLocationName,intLocationId,getAllLocations,originalItemId);
			let totalAvailable = 0;
			let itemsObj = {};
			let itemsOrder = [];
			let oldestItemId = 0;
			let oldestItemQty = 0;
			let itemCt = 0;
			if (itemGroupResults.totalAvailable) {
				totalAvailable = itemGroupResults.totalAvailable;
				itemsObj = itemGroupResults.itemsObj;
				itemsOrder = itemGroupResults.itemsOrder;
				oldestItemId = itemGroupResults.oldestItemId;
				oldestItemQty = itemGroupResults.oldestItemQty;
				itemCt = itemGroupResults.itemCt;
				if (totalAvailable !== 0 && itemCt > 1) {
					let table = '<table style="font-size: 12px; color: #6F6F6F; border-collapse: collapse">'+
						'<tr>'+
						'<td colspan="3" style="padding: 2px;""><b>Supersession Group '+groupId+'</b><br />If entered Item has quantity available it is listed in bold.</td>'+
						'</tr>'+
						'<tr>'+
						'<td colspan="3" style="padding: 2px; color: red">Items from other locations are in red.</td>'+
						'</tr>'+
						'<tr>'+
						'<td style="padding: 2px; font-weight: bold;">Item</td>'+
						'<td style="padding: 2px; font-weight: bold; padding-right: 10px;">Available</td>'+
						'<td style="padding: 2px; font-weight: bold;">Location</td>'+
						'</tr>';

					// want these in order of date created
					for (let i = 0; i < itemsOrder.length; i++) {
						let itemId = itemsOrder[i];
						for (let i = 0; i < locations[gmFord][intLocationName].length; i++) {
							let locName = locations[gmFord][intLocationName][i];
							if (!itemsObj[itemId][locName]) {
								continue;
							}

							if (itemsObj[itemId][locName]['availQty'] === 0) {
								continue;
							}
							let color = (locName !== intLocationName) ? ' color: red;' : '';
							table += '<tr>';
							if (itemId == originalItemId) {
								table += '<td style="padding: 2px;'+color+'"><b>'+itemsObj[itemId][locName]['name']+'</b></td>';
							} else {
								table += '<td style="padding: 2px;'+color+'">'+itemsObj[itemId][locName]['name']+'</td>';
							}
							table += '<td style="text-align:right; padding: 2px 10px 2px 2px;'+color+'">'+itemsObj[itemId][locName]['availQty']+'</td>'+
								'<td style="padding: 2px;'+color+'">'+locName+'</td>'+
								'</tr>';
						}
					}
					table += '</table>';
					rec.setValue({fieldId: 'custbody_8q_so_supersession_item_avail', value: table});
					if (originalItemId != oldestItemId || oldestItemQty < qty) {
						let message = 'There is a total of ' + totalAvailable + ' quantity among different versions and locations of this '+
									'item from the same supersession group.<br />'+table;
						if (oldestItemQty < qty) {
							message += '<br />Since the oldest item\'s quantity available is less than '+qty+', '+
								'additional items in the supersession group will be added to complete '+
								'the total quantity. Items in red will not be used.';
						}
						dialog.create({
							title: 'Available Item Versions',
							message: message,
							buttons: [
								{label: 'Use Item Entered', value: true},
								{label: 'Use Supersession', value: false}
							]
						}).then(success).catch(failure);
						// If we don't return false here, script goes on before they click a button
						return false;
						function success(ans) {
							if (ans) {
								rec.setCurrentSublistValue({sublistId: 'item', fieldId: 'custcol_supersession_overide', value: true});
								rec.commitLine({sublistId: 'item'});
								groupIdChecked[groupId] = false;
								return true;
							} else {
								rec.setCurrentSublistValue({sublistId: 'item', fieldId: 'custcol_nsts_item_supersession_impl', value: true});
								// Want to addItems in sublistChanged
								implementSupersession = true;
								rec.commitLine({sublistId: 'item'});
								return true;
							}
						}
						function failure(ans) {
							alert('Error creating Supersession Item list: '+ans);
						}
					} else if (totalAvailable < qty) {
//						return false;
					}
				}
			}
		} catch(e){
			if (e.message.match(/Permission Violation/) ) {
				log.audit('Permission', 'userPermission '+userPermission+', error: '+e.message);
			} else {
				log.error('Error',e.message);
			}
		}
		return true;
	}

	/**
		* Function to be executed after sublist is inserted, removed, or edited.
		*
		* @param {Object} context
		* @param {Record} context.currentRecord - Current form record
		* @param {string} context.sublistId - Sublist name
		*
		* @since 2015.2
		*/
	function sublistChanged(context) {
		let rec = context.currentRecord;
		let line = rec.getCurrentSublistIndex({sublistId: 'item'});
		if (implementSupersession) {
			// set back to false so addItems commits don't cause a loop
			implementSupersession = false;
			let itemId = rec.getCurrentSublistValue({sublistId: 'item', fieldId: 'item'});
			if (!isEmpty(itemId)) {
				let groupId = search.lookupFields({
					type: 'item',
					id: itemId,
					columns: [
						'custitem_item_supersession_grp_id',
						]
				}).custitem_item_supersession_grp_id;
				addItems(rec);
				// set to false so subsequent lines are checked
				groupIdChecked[groupId] = false;
				// Empty for next line
				itemGroupResults = {};
			}
		}
		return true;
	}

	function addItems(rec) {

		let updatedLine = rec.getCurrentSublistIndex({sublistId: 'item'});

		let originalItemId = rec.getCurrentSublistValue({
			sublistId: 'item',
			fieldId: 'item',
		});
		if (isEmpty(originalItemId)) {
			return true;
		}
		let locName = rec.getCurrentSublistText({
			sublistId: 'item',
			fieldId: 'inventorylocation'
		});

		let locId = rec.getCurrentSublistValue({
			sublistId: 'item',
			fieldId: 'inventorylocation'
		});

		let commitInventory = rec.getCurrentSublistValue({
			sublistId: 'item',
			fieldId: 'commitinventory'
		});

		let itemData = search.lookupFields({
			type: 'item',
			id: originalItemId,
			columns: [
				'custitem_item_supersession_grp_id',
				'custitem_8q_gm',
				'custitem_8q_ford'
				]
		});

		let groupId = itemData.custitem_item_supersession_grp_id;
		let gmFord = (itemData.custitem_8q_gm) ? 'GM' : (itemData.custitem_8q_ford) ? 'FORD' : '';

		// Include only items in Customer Fulfillment Location
		let getAllLocations = false;
		// done in validateLine - they always want all locations available for popup
//		itemGroupResults = getItemGroupResults(groupId,gmFord,locName,locId,getAllLocations);
		if (!itemGroupResults.locationAvailable) {
			return true;
		}
		let itemsObj = itemGroupResults.itemsObj;
		let itemsOrder = itemGroupResults.itemsOrder;
		let oldestItemId = itemGroupResults.oldestItemId;
		let oldestItemQty = itemGroupResults.oldestItemQty;
		let newestItemId = itemGroupResults.newestItemId;

		let lineQty = rec.getCurrentSublistValue({
			sublistId: 'item',
			fieldId: 'quantity'
		});
		let linePrice = rec.getCurrentSublistValue({
			sublistId: 'item',
			fieldId: 'price'
		});

		// v2.2 added
		let item_rate = rec.getCurrentSublistValue({
			sublistId: 'item',
			fieldId: 'rate'
		});
		let item_amount = rec.getCurrentSublistValue({
			sublistId: 'item',
			fieldId: 'amount'
		});
		let lpo_package_num = rec.getCurrentSublistValue({
			sublistId: 'item',
			fieldId: 'custcol_nsts_lpo_package_num'
		});
		let lpo_txn_id = rec.getCurrentSublistValue({
			sublistId: 'item',
			fieldId: 'custcol_8q_lpo_txn_id'
		});
		let qtyRemaining = lineQty;
		let itemSupersessionNameForDescription = '';
		let finalSuperseededItem = 0;
		try {
			for (let i = 0; i < itemsOrder.length; i++) {
				let itemId = itemsOrder[i];
				for (let itemLocName in itemsObj[itemId]) {
					if (itemLocName !== locName) {
						continue;
					}
					if (itemsObj[itemId][itemLocName]['availQty'] > 0 && qtyRemaining > 0 && itemId != newestItemId) {
						let qtyToUse = 0;
						if (itemsObj[itemId][itemLocName]['availQty'] >= qtyRemaining) {
							qtyToUse = qtyRemaining
						} else {
							qtyToUse = itemsObj[itemId][itemLocName]['availQty'];
						}
						qtyRemaining = qtyRemaining - qtyToUse;
						finalSuperseededItem = itemId;
						itemSupersessionNameForDescription = itemsObj[itemId][itemLocName]['name'].toString();
					}

					if (qtyRemaining > 0 && itemId == newestItemId) {
						finalSuperseededItem = itemId;
						itemSupersessionNameForDescription = itemsObj[itemId][itemLocName]['name'].toString();
					}
				}
			}
		} catch (e) {
			alert('get final item error '+e.message);
		}

		let qtyUsed = 0;
		qtyRemaining = lineQty;

		try {
			rec.removeLine({
				sublistId: 'item',
				line: updatedLine,
				ignoreRecalc: true
			});
		} catch (e) {
			alert('remove line '+updatedLine+', error '+e.message);
		}
		try {
			let lineCt = 0;
			for (let i = 0; i < itemsOrder.length; i++) {
				let itemId = itemsOrder[i];
				if (qtyRemaining == 0) {
					break;
				}

				for (let itemLocName in itemsObj[itemId]) {
					if (itemLocName !== itemLocName) {
						continue;
					}

					if (qtyRemaining > 0 && itemsObj[itemId][itemLocName]['availQty'] > 0 && itemId != newestItemId) {

						try {
							rec.insertLine({
								sublistId: 'item',
								line: updatedLine,
								ignoreRecalc: true
							});
						} catch (e) {
							alert('insert line '+updatedLine+' error '+e.message);
						}
						let qtyToUse = 0;
						if(itemsObj[itemId][itemLocName]['availQty'] >= qtyRemaining) {
							qtyToUse = qtyRemaining
						} else {
							qtyToUse = itemsObj[itemId][itemLocName]['availQty']
						}

						rec.setCurrentSublistValue({
							sublistId: 'item',
							fieldId: 'custcol_nsts_item_supersession_impl',
							value: true,
							ignoreFieldChange: true
						});

						rec.setCurrentSublistValue({
							sublistId: 'item',
							fieldId: 'item',
							value: itemId
						});

						if (finalSuperseededItem != itemId) {

							rec.setCurrentSublistValue({
								sublistId: 'item',
								fieldId: 'description',
								value: itemsObj[itemId][itemLocName]['description'] + ' - Superseded By : ' + itemSupersessionNameForDescription,
								ignoreFieldChange: true
							});

							rec.setCurrentSublistValue({
								sublistId: 'item',
								fieldId: 'custcol_nsts_superseded_item',
								value: finalSuperseededItem,
								ignoreFieldChange: true
							});
						}

						if (!isEmpty(linePrice)) {
							rec.setCurrentSublistValue({
								sublistId: 'item',
								fieldId: 'price',
								value: linePrice,
								ignoreFieldChange: false
							});
						}
						if (linePrice == -1) {
							rec.setCurrentSublistValue({
								sublistId: 'item',
								fieldId: 'rate',
								value: item_rate,
								ignoreFieldChange: false
							});
						}

						rec.setCurrentSublistValue({
							sublistId: 'item',
							fieldId: 'quantity',
							value: qtyToUse,
						});

						rec.setCurrentSublistValue({
							sublistId: 'item',
							fieldId: 'commitinventory',
							value: commitInventory,
						});

						if (!isEmpty(lpo_package_num)) {
							rec.setCurrentSublistValue({
								sublistId: 'item',
								fieldId: 'custcol_nsts_lpo_package_num',
								value: lpo_package_num,
							});
						}

						if (!isEmpty(lpo_txn_id)) {
							rec.setCurrentSublistValue({
								sublistId: 'item',
								fieldId: 'custcol_8q_lpo_txn_id',
								value: lpo_txn_id,
								ignoreFieldChange: true
							});
						}

						try {
							rec.commitLine({sublistId: 'item'});
						} catch (e) {
							alert('commit line '+updatedLine+', not final item, error '+e.message);
						}

						lineCt++;
						updatedLine++;
						qtyUsed = qtyUsed + qtyToUse;
						qtyRemaining = qtyRemaining - qtyToUse;
					}

					if (itemId == newestItemId && qtyRemaining > 0) {

						try {
							rec.insertLine({
								sublistId: 'item',
								line: updatedLine,
								ignoreRecalc: true
							});
						} catch (e) {
							alert('insert line '+updatedLine+' newest item error '+e.message);
						}

						rec.setCurrentSublistValue({
							sublistId: 'item',
							fieldId: 'custcol_nsts_item_supersession_impl',
							value: true
						});

						rec.setCurrentSublistValue({
							sublistId: 'item',
							fieldId: 'item',
							value: itemId
						});

						rec.setCurrentSublistValue({
							sublistId: 'item',
							fieldId: 'quantity',
							value: qtyRemaining
						});

						// v2.2 added
						if (!isEmpty(linePrice)) {
							rec.setCurrentSublistValue({
								sublistId: 'item',
								fieldId: 'price',
								value: linePrice,
								ignoreFieldChange: false
							});
						}
						if (linePrice == -1) {
							rec.setCurrentSublistValue({
								sublistId: 'item',
								fieldId: 'rate',
								value: item_rate
							});
						}

						rec.setCurrentSublistValue({
							sublistId: 'item',
							fieldId: 'commitinventory',
							value: commitInventory,
						});

						if (!isEmpty(lpo_package_num)) {
							rec.setCurrentSublistValue({
								sublistId: 'item',
								fieldId: 'custcol_nsts_lpo_package_num',
								value: lpo_package_num,
							});
						}

						if (!isEmpty(lpo_txn_id)) {
							rec.setCurrentSublistValue({
								sublistId: 'item',
								fieldId: 'custcol_8q_lpo_txn_id',
								value: lpo_txn_id,
								ignoreFieldChange: true
							});
						}

						try {
							rec.commitLine({sublistId: 'item'});
						} catch (e) {
							alert('commit line '+updatedLine+', final item, error '+e.message);
						}
						qtyRemaining = 0;
					}
					if (qtyRemaining == 0) {
						break;
					}
				}
			}
		} catch (e) {
			alert('add items error '+e.message);
		}
		return true;
	}

	function getItemGroupResults(groupId,gmFord,intLocationName,intLocationId,getAllLocations,originalItemId) {
		let supersessionSearchId = search.lookupFields({
			type: 'customrecord_ns_customization_pref',
			id: 1,
			columns: ['custrecord_is_item_supersession_ss']
		}).custrecord_is_item_supersession_ss[0].value;
		// This search returns: Internal ID, Name, Available, Item Supersession Group ID, Description, Location Available, Inventory Location
		// Filters: Inventory Item, Inactive is false, Item Supersession Group ID is not empty, Exclude Item Supersession is false,
		// filters added:
		let itemGroupSearch = search.load({
			id: supersessionSearchId
		});

		let groupFilter = search.createFilter({
			name: 'custitem_item_supersession_grp_id',
			operator: search.Operator.EQUALTO,
			values: groupId
		});

		itemGroupSearch.filters.push(groupFilter);

		if (!getAllLocations) {
			let locationFilter = search.createFilter({
				name: 'internalid',
				join: 'inventorylocation',
				operator: search.Operator.ANYOF,
				values: intLocationId
			});

			itemGroupSearch.filters.push(locationFilter);
		}
		let searchResults = getAllResults(itemGroupSearch);
		let result = {};
		if (searchResults.length > 1 && locations[gmFord][intLocationName]) {

			// If there isn't another item to substitute or add, then we don't want the UE script to call
			// addItems, since that deletes the current item and then adds it back.
			let otherQty = false;

			let totalAvailable = 0;
			let locationAvailable = 0;
			let itemsObj = {};
			let itemsOrder = [];
			let oldestItemId = 0;
			let oldestItemQty = 0;
			let newestItemId = 0;
			let newestItemName = '';
			let newestItemDesc = '';
			let itemCt = 0;


			for (y = 0; y < searchResults.length; y++) {
				// If location isn't in this location array, skip it
				if (locations[gmFord][intLocationName].indexOf(searchResults[y].getText('inventorylocation')) === -1) {
					continue;
				}
				if (searchResults[y].getValue('custitem_nsps_exclude_item_supersessin')) {
					continue;
				}

				let itemId = Number(searchResults[y].getValue('internalid'));
				// Don't want to include locations which have no qty, but do need newest item in location param in itemsObj
				// Only needed for current location
				if (searchResults[y].getValue('inventorylocation') === intLocationId) {
					newestItemId = itemId;
					newestItemName = searchResults[y].getValue('itemid') || '';
					newestItemDesc = searchResults[y].getValue('salesdescription') || '';
				}
				let availQty = parseInt(searchResults[y].getValue('locationquantityavailable')) || 0;

				if (availQty === 0) {
					continue;
				}
				if (originalItemId !== itemId) {
					otherQty = true;
				}
				itemCt++;
				if (!itemsObj[itemId]) {
					itemsOrder.push(itemId);
					itemsObj[itemId] = {};
				}

				itemsObj[itemId][searchResults[y].getText('inventorylocation')] = {
					availQty: availQty,
					name: searchResults[y].getValue('itemid') || '',
					description: searchResults[y].getValue('salesdescription') || '',
					locId: searchResults[y].getValue('inventorylocation')
				};

				if (oldestItemId === 0) {
					oldestItemId = itemId;
					oldestItemQty = availQty;
				}

				totalAvailable += availQty;
				if (searchResults[y].getText('inventorylocation') === intLocationName) {
					locationAvailable += availQty;
				}

			}
			if (!itemsObj[newestItemId]) {
				itemsObj[newestItemId] = {};
				itemsObj[newestItemId][intLocationName] = {
					availQty: 0,
					name: newestItemName,
					description: newestItemDesc,
					locId: intLocationId
				};
			}
			if (!otherQty) {
				totalAvailable = 0;
				locationAvailable = 0;
			}
			result.newestItemId = newestItemId;
			result.oldestItemId = oldestItemId;
			result.oldestItemQty = oldestItemQty;
			result.totalAvailable = totalAvailable;
			result.locationAvailable = locationAvailable;
			result.itemCt = itemCt;
			result.itemsObj = itemsObj;
			result.itemsOrder = itemsOrder;

		}
		return result;
	}

	function getFulfillmentLoc(id,rec) {
		if (!id) {
			rec.setValue({fieldId: 'custbody_8q_fulfillment_f', value: ''});
			return '';
		}
		try {
			let loc = search.lookupFields({
				type: 'customer',
				id: id,
				columns: ['custentity_8q_fulfillment_f']
			}).custentity_8q_fulfillment_f;
			if (loc && loc.length > 0) {
				return loc[0].value;
			}
		} catch (e) {
		}
		return '';
	}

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

	function isEmpty(stValue) {
	 return ((stValue === '' || stValue == null || stValue == undefined)
		 || (stValue.constructor === Array && stValue.length == 0)
		 || (stValue.constructor === Object && (function(v){for(let k in v)return false;return true;})(stValue)));
	};

	return {
		pageInit: pageInit,
		fieldChanged: fieldChanged,
		validateField: validateField,
		validateLine: validateLine,
		sublistChanged: sublistChanged
	};

});
