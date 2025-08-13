/**
 * @NApiVersion 2.1
 * @NScriptType MapReduceScript
 * @NModuleScope SameAccount
 */
/*
	Author : Fred McIntyre, 8Quanta fred@8quanta.com
	Created Date : 1/9/2024
	Purpose : Report - Find Sales Orders with lines where Supersession Implemented is not checked and there is a backorder
			a. If it is an older part, and there is a back order, include in report.
			b. If it is a new part, and there is a back order, and there is an older part available in the location, include in report.

*/
define(['N/search','N/record','N/runtime','N/url','N/email'],function(search,record,runtime,url,email) {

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

		let srch = search.create({
			type: 'salesorder',
			filters: [
				{name: 'type', operator: 'anyof', values: ['SalesOrd']}, 
				{name: 'internalid', join: 'customer', operator: 'noneof', values: ['1227','1776']}, 
				{name: 'status', operator: 'anyof', values: ['SalesOrd:D','SalesOrd:A','SalesOrd:E','SalesOrd:B']}, 
				{name: 'mainline', operator: 'is', values: ['F']}, 
				{name: 'custcol_nsts_item_supersession_impl', operator: 'is', values: ['F']}, 
				{name: 'custcol_item_supersession_grp_id', operator: 'isnotempty',values: ['']}, 
//				{name: 'datecreated', operator: 'on', values: ['yesterday']},
				{name: 'formulanumeric', operator:'greaterthan', values:['0'],formula:'{quantity}-NVL({quantitycommitted},0)-NVL({quantityshiprecv},0)'},
				{name: 'context',join:'systemnotes',operator:'anyof',values:['UIF']},
				{name: 'type',join:'systemnotes',operator:'is',values:['T']}
			],
			columns: [
				{name: 'createdby'},
				{name: 'entity'},
				{name: 'tranid'},
				{name: 'item'},
				{name: 'quantity'},
				{name: 'datecreated'},
				{name: 'inventorylocation'},
				{name: 'custcol_item_supersession_grp_id'},
				{name: 'formulanumeric',type:'float',formula:'{quantity}-NVL({quantitycommitted},0)-NVL({quantityshiprecv},0)'}
			]
		});
		let result = getAllResults(srch);
		
		return result;

	}

	/**
		* Executes when the map entry point is triggered and applies to each key/value pair.
		*
		* @param {MapSummary} context - Data collection containing the key/value pairs to process through the map stage
		* @since 2015.1
		*/
	function map(context) {

try {
		let value = JSON.parse(context.value);
		let soId = value.id;
		let values = value.values;

		let itemId = Number(values.item[0].value);
		let itemName = values.item[0].text;
		let createdBy = values.createdby[0].text;
		let groupId = values.custcol_item_supersession_grp_id;
		let dateCreated = values.datecreated;
		let quantity = values.quantity;
		let backordered = values.formulanumeric;
		let customer = values.entity[0].text;
		let tranid = values.tranid;
		let invLocId = 0;
		let invLocName = '';
		if (values.inventorylocation.length > 0) {
			invLocId = values.inventorylocation[0].value;
			invLocName = values.inventorylocation[0].text;
		} else {
			context.write({
				key: soId,
				value: {
					groupId: groupId,
					itemId: itemId,
					itemName: itemName,
					backordered: backordered,
					dateCreated: dateCreated,
					customer: customer,
					createdBy: createdBy,
					quantity: quantity,
					tranid: tranid,
					older: {},
					newer: {},
					invLocName: 'None - unable to look for parts'
				}
			});
			return true;
		}

		let items = getItemGroupResults(groupId,invLocId);

		if (Object.keys(items).length === 0) {
			context.write({
				key: soId,
				value: {
					noItems: true
				}
			});
			return true;
		}
		let older = {};
		let newer = {};
		let same = {};
		for (let item in items) {
			item = Number(item);
			// older
			if (item < itemId) {
				older[item] = {};
				older[item] = items[item];
			} else if (item > itemId) {
				newer[item] = {};
				newer[item] = items[item];
//			} else if (item === itemId) {
//				same[item] = {};
//				same[item] = items[item];
			}
		}
		if (Object.keys(older).length === 0 && Object.keys(newer).length === 0 && Object.keys(same).length === 0) {
			context.write({
				key: soId,
				value: {
					noItems: true
				}
			});
			return true;
		}
		context.write({
			key: soId,
			value: {
				groupId: groupId,
				older: older,
				newer: newer,
				same: same,
				itemId: itemId,
				itemName: itemName,
				backordered: backordered,
				invLocName: invLocName,
				dateCreated: dateCreated,
				customer: customer,
				createdBy: createdBy,
				quantity: quantity,
				tranid: tranid
			}
		});

} catch (e) {
	log.error('l','map er '+e.message);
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
		try {
			let soId = context.key;

			let dateCreated = '';
			let createdBy = '';
			let customer = '';
			let tranid = '';
			let report = '';
			let olderList = '';
			let sameList = '';
			let newerList = '';
			for (let i = 0; i < context.values.length; i++) {
				let values = JSON.parse(context.values[i]);
				if (values.noItems) {
					context.write({
						key: soId,
						value: {noItems: true}
					});
					return true;
				}
				
				let newer = values.newer;
				let same = values.same;
				dateCreated = values.dateCreated.replace(/ .*$/,'');
				customer = values.customer;
				createdBy = values.createdBy
				tranid = values.tranid;
				let itemURL = url.resolveRecord({
					recordType: 'inventoryitem',
					recordId: values.itemId,
					isEditMode: false
				});
				report += 'Backordered Part: <a href="'+itemURL+'">'+values.itemName+'</a>, '+
					'Quantity: '+values.quantity+', Backordered: '+values.backordered+'<br />'+
					'Inventory Location: '+values.invLocName+', Supersession Group ID: '+values.groupId+'<br />';
				
				if (Object.keys(values.older).length > 0) {
					report += 'Older part availability:<br />';
					for (let item in values.older) {
						itemURL = url.resolveRecord({
							recordType: 'inventoryitem',
							recordId: item,
							isEditMode: false
						});
						report += '<a href="'+itemURL+'">'+values.older[item]['name']+'</a>, '+
							values.older[item]['description']+', Available: '+values.older[item]['availQty']+'<br /><br />';
					}
				}
				if (Object.keys(values.newer).length > 0) {
					report += 'Newer part availability:<br />';
					for (let item in values.newer) {
						itemURL = url.resolveRecord({
							recordType: 'inventoryitem',
							recordId: item,
							isEditMode: false
						});
						report += '<a href="'+itemURL+'">'+values.newer[item]['name']+'</a>, '+
							values.newer[item]['description']+', Available: '+values.newer[item]['availQty']+'<br /><br />';
					}
				}
/*
				if (Object.keys(values.same).length > 0) {
					report += 'Same part availability:<br />';
					for (let item in values.same) {
						itemURL = url.resolveRecord({
							recordType: 'inventoryitem',
							recordId: item,
							isEditMode: false
						});
						report += '<a href="'+itemURL+'">'+values.same[item]['name']+'</a>, '+
							values.same[item]['description']+', Available: '+values.same[item]['availQty']+'<br /><br />';
					}
				}
*/
			}
			let soURL = url.resolveRecord({
				recordType: 'salesorder',
				recordId: soId,
				isEditMode: true
			});

			report = '<a href="'+soURL+'">'+tranid+'</a>, Customer: '+customer+'<br />'+
				'Created By: '+createdBy+' on '+dateCreated+'<br />'+report;
			context.write({
				key: soId,
				value: {report: report+'<br /><br />'}
			});
		} catch (e) {
			log.error('l','reduce error '+e.message);
		}
		
		return true;
	}


	/**
		* Executes when the summarize entry point is triggered and applies to the result set.
		*
		* @param {Summary} summary - Holds statistics regarding the execution of a map/reduce script
		* @since 2015.1
		*/
	function summarize(summary) {
		try {
			let report = '';
			summary.output.iterator().each(function(key, value) {
				let vals = JSON.parse(value);
				if (vals.report) {
					report += vals.report;
				}
				return true;
			});
			if (report === '') {
				report = 'No Sales Orders with backordered items not using supersession.';
			}
			let emailFrom = runtime.getCurrentScript().getParameter({name: 'custscript_8q_supersn_report_email_from'});
			let emailToString = runtime.getCurrentScript().getParameter({name: 'custscript_8q_supersn_report_email_to'}).replace(/ /g,'');
			let emailTo = (emailToString.match(/,/)) ? emailToString.split(',') : emailToString;
			email.send({
				author : emailFrom, 
				recipients : emailTo, 
				subject : 'Sales Order Supersession Backorders', 
				body : '<span style="font-size: 12px; font-family:sans-serif">'+report+'</span>'
			});
		} catch (e) {
			log.error('l','summarize error '+e.message);
		}
		return true;
	}

	function getItemGroupResults(groupId,intLocationId) {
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

		let locationFilter = search.createFilter({
			name: 'internalid',
			join: 'inventorylocation',
			operator: search.Operator.ANYOF,
			values: intLocationId
		});

		itemGroupSearch.filters.push(locationFilter);

		let itemGroupResults = getAllResults(itemGroupSearch);
		let itemsObj = {};

		if (itemGroupResults.length > 1) {


			for (y = 0; y < itemGroupResults.length; y++) {
				let itemId = Number(itemGroupResults[y].getValue('internalid'));

				let availQty = parseInt(itemGroupResults[y].getValue('locationquantityavailable')) || 0;
				if (availQty === 0) {
					continue;
				}
				if (!itemsObj[itemId]) {
					itemsObj[itemId] = {};
				}

				itemsObj[itemId] = {
					availQty: availQty,
					name: itemGroupResults[y].getValue('itemid') || '',
					description: itemGroupResults[y].getValue('salesdescription') || '',
				};

			}
		}
		return itemsObj;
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

	return {
		getInputData: getInputData,
		map: map,
		reduce: reduce,
		summarize: summarize
	};

});
