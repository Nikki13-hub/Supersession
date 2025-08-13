/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 * @NModuleScope SameAccount
 */
/*
	Author : Fred McIntyre, 8Quanta fred@8quanta.com
	Created Date : Do Supersession item selections for non-UI Sales Orders
	Purpose :
*/

define(['N/search','N/record','N/runtime','./8q_lib_so_supersession.js'],function(search,record,runtime,ssLib) {

	/**
		* Function definition to be after record is saved to the database.
		*
		* @param {Object} context
		* @param {Record} context.newRecord - New record
		* @param {Record} context.oldRecord - Old record
		* @param {string} context.type - Trigger type
		* @Since 2015.2
		*/

	function afterSubmit(context) {
		if (runtime.executionContext === runtime.ContextType.USER_INTERFACE || context.type !== 'create') {
			return true;
		}
		let rec = record.load({type: 'salesorder', id: context.newRecord.id, isDynamic: true});
		let ct = rec.getLineCount({sublistId: 'item'});
		for (let i = 0; i < ct; i++) {

			rec.selectLine({sublistId: 'item', line: i});
			let itemId = Number(rec.getCurrentSublistValue({sublistId: 'item', fieldId: 'item', line: i}));

			let itemData = search.lookupFields({
				type: 'item',
				id: itemId,
				columns: [
					'custitem_nsps_exclude_item_supersessin',
					'custitem_item_supersession_grp_id',
					'custitem_8q_gm',
					'custitem_8q_ford'
					]
			});

			let groupId = itemData.custitem_item_supersession_grp_id;
			if (isEmpty(groupId)) {
				return true;
			}

			let exclude = itemData.custitem_nsps_exclude_item_supersessin;
			let gmFord = (itemData.custitem_8q_gm) ? 'GM' : (itemData.custitem_8q_ford) ? 'FORD' : '';
			if (exclude || isEmpty(gmFord)) {
				continue;
			}

			let invtLocId = rec.getCurrentSublistValue({
				sublistId: 'item',
				fieldId: 'inventorylocation'
			});
			let invtLocName = '';
			if (invtLocId) {
				invtLocName = rec.getCurrentSublistText({
					sublistId: 'item',
					fieldId: 'inventorylocation'
				});
			} else {
				invtLocId = rec.getValue({fieldId: 'custbody_8q_fulfillment_f'});
				invtLocName = rec.getText({fieldId: 'custbody_8q_fulfillment_f'});
			}
			let getAllLocations = false;
			let itemGroupResults = ssLib.getItemGroupResults(groupId,gmFord,invtLocName,invtLocId,getAllLocations,itemId);
			if (isEmpty(itemGroupResults)) {
				return true;
			}
			let values = {
				groupId: groupId,
				tranId: rec.id,
				itemId: itemId,
				lineuniquekey: rec.getCurrentSublistValue({sublistId: 'item', fieldId: 'lineuniquekey'}),
				quantity: Number(rec.getCurrentSublistValue({sublistId: 'item', fieldId: 'quantity'})),
				price: rec.getCurrentSublistValue({sublistId: 'item', fieldId: 'price'}),
				rate: rec.getCurrentSublistValue({sublistId: 'item', fieldId: 'rate'}),
				lpo: rec.getCurrentSublistValue({sublistId: 'item', fieldId: 'custcol_nsts_lpo_package_num'}),
				lpoTxnId: rec.getCurrentSublistValue({sublistId: 'item', fieldId: 'custcol_8q_lpo_txn_id'}),
				apr: rec.getCurrentSublistValue({sublistId: 'item', fieldId: 'cseg1'}),
				department: rec.getCurrentSublistValue({sublistId: 'item', fieldId: 'department'}),
				commitInventory: rec.getCurrentSublistValue({sublistId: 'item', fieldId: 'commitinventory'}),
				locId: rec.getCurrentSublistValue({sublistId: 'item',fieldId: 'location'}),
				invtLocId: invtLocId,
				invtLocName: invtLocName,
				itemGroupResults: itemGroupResults,
			};
			let addResult = ssLib.addItems(rec,values);
			if (addResult.error) {
				log.error('l','SO ID '+rec.id+', Add Items error: '+addResult.error);
			}
		}
		rec.save();
		return true;
	}

	function isEmpty(stValue) {
	 return ((stValue === '' || stValue == null || stValue == 'null' || stValue == undefined || stValue == 'undefined')
		 || (stValue.constructor === Array && stValue.length == 0)
		 || (stValue.constructor === Object && (function(v){for(let k in v)return false;return true;})(stValue)));
	};

	return {
		afterSubmit: afterSubmit
	};

});
