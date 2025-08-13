/**
 * @NApiVersion 2.1
 * @NScriptType MapReduceScript
 * @NModuleScope SameAccount
 */
/*
	Author : Fred McIntyre, 8Quanta fred@8quanta.com
	Created Date : 1/9/2024
	Purpose : Update
			a. Only for Sales Orders not created in UI
			b. Only for Customers 12586 GENERAL MOTORS CORP-LPO and 185D FORD MOTOR CO_DIO
				on 2/9/2024 Scott said: "It should be any customer with a backorder and supersession."
			c. If there is a back order:
				i. Look for older parts in the same location. Use older parts quantities. If that doesn't fulfill total quantity, use newer part.
				ii. If the part is the oldest look for newer parts for remaining quantity

*/
define(['N/search','N/record','N/runtime','N/email','./8q_lib_so_supersession.js'],function(search,record,runtime,email,ssLib) {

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
		// ID 1227: 185D FORD MOTOR CO_DIO
		// ID 1776: 1256 GENERAL MOTORS CORP-LPO
//				{name: 'internalid', join: 'customer', operator: 'anyof', values: ['1227','1776']},
	function getInputData() {

		let srch = search.create({
			type: 'salesorder',
			filters: [
				{name: 'status', operator: 'anyof', values: ['SalesOrd:D','SalesOrd:A','SalesOrd:E','SalesOrd:B']},
				{name: 'mainline', operator: 'is', values: ['F']},
				{name: 'custcol_nsts_item_supersession_impl', operator: 'is', values: ['F']},
				{name: 'custcol_item_supersession_grp_id', operator: 'isnotempty',values: ['']},
				{name: 'formulanumeric', operator:'greaterthan', values:['0'],formula:'{quantity}-NVL({quantitycommitted},0)-NVL({quantityshiprecv},0)'},
				{name: 'context',join:'systemnotes',operator:'noneof',values:['UIF']},
				{name: 'type',join:'systemnotes',operator:'is',values:['T']}
			],
			columns: [
				{name: 'lineuniquekey'},
				{name: 'item'},
				{name: 'inventorylocation'},
				{name: 'location'},
				{name: 'department'},
				{name: 'cseg1'},
				{name: 'custcol_item_supersession_grp_id'},
				{name: 'quantity'},
				{name: 'rate'},
				{name: 'pricelevel'},
				{name: 'tranid'},
				{name: 'commit'},
				{name: 'custcol_nsts_lpo_package_num'},
				{name: 'custcol_8q_lpo_txn_id'},
				{name: 'custitem_8q_gm',join:'item'},
				{name: 'custitem_8q_ford',join:'item'},
			]
		});

		let srchResults = ssLib.getAllResults(srch);
		if (isEmpty(srchResults)) {
			log.error('l','no search results ');
		} else {
			log.error('l','ct '+srchResults.length);
		}
		return srchResults;

	}

	/**
		* Executes when the map entry point is triggered and applies to each key/value pair.
		*
		* @param {MapSummary} context - Data collection containing the key/value pairs to process through the map stage
		* @since 2015.1
		*/
	function map(context) {
/*
log.error('l','map context '+JSON.stringify(context));
map context
{
	"type":"mapreduce.MapContext",
	"isRestarted":false,
	"executionNo":1,
	"key":"0",
	"value":{
		"recordType":"salesorder",
		"id":"20800750",
		"values":{
			"lineuniquekey":"62846948",
			"item":[{"value":"58986","text":"3314851.000"}],
			"inventorylocation":[{"value":"76","text":"Custom Koncepts"}],
			"location":[{"value":"76","text":"Custom Koncepts"}],
			"department":[],
			"cseg1":[],
			"custcol_item_supersession_grp_id":"58986",
			"quantity":"1",
			"rate":"133.51",
			"pricelevel":[{"value":"-1","text":"Custom"}],
			"tranid":"SO119857",
			"commit":[{"value":"1","text":"Available Qty"}],
			"custcol_nsts_lpo_package_num":"",
			"item.custitem_8q_gm":false,
			"item.custitem_8q_ford":false
		}
	}
}
*/
		let value = JSON.parse(context.value);
		let soId = value.id;

		try {
			let groupId = value.values.custcol_item_supersession_grp_id || 0;
			let gmFord = (value.values['item.custitem_8q_gm']) ? 'GM' : (value.values['item.custitem_8q_ford']) ? 'FORD' : '';
			let invtLocId = 0;
			let invtLocName = '';
			// Turns out inventorylocation could be empty
			if (value.values.inventorylocation.length > 0) {
				invtLocId = value.values.inventorylocation[0].value;
				invtLocName = value.values.inventorylocation[0].text;
			} else if (value.values.location.length > 0) {
				invtLocId = value.values.location[0].value;
				invtLocName = value.values.location[0].text;
			}
			let itemId = Number(value.values.item[0].value);
			if (groupId === 0 || invtLocId === 0 || gmFord === '') {
				context.write({
					key: soId,
					value: {
						itemId: itemId,
						groupId: groupId,
						error: 'Missing groupId: '+groupId+', Inventory Location: '+invtLocId+', or GM and Ford: '+gmFord
					}
				});
				return true;
			}

			// location could be empty - probably because it is getting it from line and it is blank on the line.
			let locId = 0;
			if (value.values.location.length > 0) {
				locId = value.values.location[0].value;
			} else {
				let loc = search.lookupFields({
					type: 'salesorder',
					id: soId,
					columns: ['location']
				});

				if (loc.location && loc.location.length > 0) {
					locId = loc.location[0].value;
				} else if (value.values.inventorylocation.length > 0) {
					locId = value.values.inventorylocation[0].value;
				}
			}

			let getAllLocations = false;
			let itemGroupResults = ssLib.getItemGroupResults(groupId,gmFord,invtLocName,invtLocId,getAllLocations,itemId);
			if (isEmpty(itemGroupResults)) {
				context.write({
					key: soId,
					value: {
						itemId: itemId,
						groupId: groupId,
						noItems: true
					}
				});
				return true;
			}

			context.write({
				key: soId,
				value: {
					groupId: groupId,
					tranId: value.values.tranid,
					itemId: itemId,
					lineuniquekey: value.values.lineuniquekey,
					quantity: Number(value.values.quantity),
					price: value.values.pricelevel[0].value,
					rate: value.values.rate,
					lpo: value.values.custcol_nsts_lpo_package_num,
					lpoTxnId: value.values.custcol_8q_lpo_txn_id,
					apr: value.values.cseg1[0].value,
					department: value.values.department[0].value,
					locId: locId,
					invtLocId: invtLocId,
					invtLocName: invtLocName,
					commitInventory: value.values.commit[0].value,
					itemGroupResults: itemGroupResults,
				}
			});
		} catch (e) {
			log.error('l','map error '+e.message+', context '+JSON.stringify(context));
		}
		return true;

	}

	/**
		* Executes when the reduce entry point is triggered and applies to each group.
		*
		* @param {ReduceSummary} context - Data collection containing the groups to process through the reduce stage
		* @since 2015.1
		*/
	function reduce(context) {
		let soId = context.key;
/*
log.error('l','reduce context '+JSON.stringify(context));
{
	"type":"mapreduce.ReduceContext",
	"isRestarted":false,
	"executionNo":1,
	"key":"29589333",
	"values":[
		{
			"groupId":"4669",
			"tranId":"SOGDFW1803114",
			"itemId":61564,
			"lineuniquekey":"88158067",
			"quantity":1,
			"price":"6",
			"rate":"67.19",
			"lpo":"70033166",
			"apr":"2",
			"department":"6",
			"locId":"13",
			"invtLocId":"102",
			"invtLocName":"Dallas Warehouse",
			"commitInventory":"1",
			"itemGroupResults":{
				"newestItemId":61564,
				"oldestItemId":43004,
				"oldestItemQty":55,
				"totalAvailable":55,
				"itemCt":1,
				"itemsObj":{
					"43004":{
						"Dallas Warehouse":{
							"availQty":55,
							"name":"85592700",
							"description":"EMBLEM PKG-BODY *BLACK)(INSTA",
							"invtLocId":"102"
						}
					},
					"61564":{
						"Dallas Warehouse":{
							"availQty":0,
							"name":"86539776",
							"description":"EMBLEM PKG-BODY *BLACK)(INSTA",
							"invtLocId":"102"
						}
					}
				},
				"itemsOrder":[43004]
			}
		}
	]
}
*/
		let errors = '';
		let processed = 0;
		let added = 0;
		let noItems = 0;
		let tranId = '';
		for (let i = 0; i < context.values.length; i++) {
			processed++;
			let values = JSON.parse(context.values[i]);
			if (values.noItems) {
				noItems++;
				continue;
			}
			let itemId = Number(values.itemId);
			tranId = values.tranId;
			let newestItemId = Number(values.itemGroupResults.newestItemId);

			let rec = record.load({type: 'salesorder', id: soId, isDynamic: true});

			let addResult = ssLib.addItems(rec,values);
			if (addResult.error) {
				log.error('l','SO ID '+soId+', Add Items error: '+addResult.error);
				errors += 'SO '+tranId+', ID '+soId+', Add Items error: '+addResult.error+'\n'
			} else {
				try {
					rec.save({ignoreMandatoryFields: true});
					added++;
				} catch (e) {
					errors = 'SO '+tranId+', ID '+soId+', Save error: '+e.message+'\n';
				}
			}
		}
		context.write({
			key: soId,
			value: {errors: errors, added: added, processed: processed, noItems: noItems, tranId: tranId}
		});
		return true;

/*
values[i]
	{
		itemId:5494,
		lineuniquekey:60972628,
		invtLocId:'50',
		invtLocName:'Phoenix Warehouse',
		itemGroupResults:{
			newestItemId:65659,
			oldestItemId:0,
			oldestItemQty:0,
			totalAvailable:0,
			itemCt:0,
			itemsObj:{
				65659:{
					availQty:0,
					name:'86530815',
					description:'SENSOR PKG-TIRE PRESS IND *INSTALL 0.10'
				}
			}
		}
	}

*/
		return true;
	}


	/**
		* Executes when the summarize entry point is triggered and applies to the result set.
		*
		* @param {Summary} summary - Holds statistics regarding the execution of a map/reduce script
		* @since 2015.1
		*/
	function summarize(summary) {

		let soIds = {};
		let sendToAdd = '';
		summary.output.iterator().each(function(key, value) {
			if (!soIds[key]) {
				soIds[key] = {errors: [], added: 0, processed: 0, noItems: 0, tranId: ''};
			}
			let vals = JSON.parse(value)
			soIds[key].tranId = vals.tranId;
			if (vals.errors) {
				soIds[key].errors.push(vals.errors);
			} else {
				soIds[key].added += vals.added;
				soIds[key].noItems += vals.noItems;
				soIds[key].processed += vals.processed;
			}

			return true;
		});

		let results = 'Results:<br />';
		for (let soId in soIds) {
			if (soIds[soId].added > 0) {
				results += soId+' '+soIds[soId].tranId+': add: '+soIds[soId].added+'<br />';
			}
			if (soIds[soId].errors.length > 0) {
				for (let i = 0; i < soIds[soId].errors.length; i++) {
					results += '   '+soIds[soId].errors[i]+'<br />';
				}
			}
		}
try {

		email.send({
			author: -5,
			recipients: 'Scottf@swagoe.com',
			subject: 'Supersession Update',
			body: results,
		});
} catch (e) {
	log.error('l','send email error '+e.message);
}
		return true;

	}

	function isEmpty(stValue) {
	 return ((stValue === '' || stValue == null || stValue == undefined)
		 || (stValue.constructor === Array && stValue.length == 0)
		 || (stValue.constructor === Object && (function(v){for(let k in v)return false;return true;})(stValue)));
	};



	return {
		getInputData: getInputData,
		map: map,
		reduce: reduce,
		summarize: summarize
	};

});
