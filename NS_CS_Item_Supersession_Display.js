/**
 * @NApiVersion 2.x
 * @NScriptType ClientScript
 * @NModuleScope SameAccount
 */
define(['N/currentRecord', 'N/record', 'N/runtime', 'N/search', '/SuiteScripts/_nscs/Libraries/NSUtilvSS2.js'],
/**
 * @param {currentRecord} currentRecord
 * @param {record} record
 * @param {runtime} runtime
 * @param {search} search
 */
function(currentRecord, record, runtime, search,NS) {
    /**
     * Function to be executed when field is changed.
     *
     * @param {Object} scriptContext
     * @param {Record} scriptContext.currentRecord - Current form record
     * @param {string} scriptContext.sublistId - Sublist name
     * @param {string} scriptContext.fieldId - Field name
     * @param {number} scriptContext.lineNum - Line number. Will be undefined if not a sublist or matrix field
     * @param {number} scriptContext.columnNum - Line number. Will be undefined if not a matrix field
     *
     * @since 2015.2
     */
    function fieldChanged(scriptContext) {

        var recSO = scriptContext.currentRecord;

        if(scriptContext.sublistId === 'item' && scriptContext.fieldId === 'item')
        {
            try{

                    // var intLocation = recSO.getValue('location');

                    // Changed by Fred McIntyre, 8quanta. This field sources from the Customer
                    // field Fulfillment Location custentity_8q_fulfillment_f
                    var intLocation = recSO.getValue('custbody_8q_fulfillment_f');

                    var intItem = recSO.getCurrentSublistValue({
                        sublistId: 'item',
                        fieldId: 'item',
                    });

                    var itemObj = search.lookupFields({
                        type: search.Type.ITEM,
                        id: intItem,
                        columns: ['custitem_item_supersession_grp_id']
                    });

                    log.debug('itemObj',itemObj.custitem_item_supersession_grp_id);

                    if (isEmpty(itemObj.custitem_item_supersession_grp_id)){

                        return true;
                    }

                    else{
                            var objSalesOrderItemSupersession = NS.getPreferences([
                                'custrecord_is_item_supersession_ss'
                            ]);

                            var itemGroupSearch = search.load({
                                id: objSalesOrderItemSupersession['custrecord_is_item_supersession_ss'].value
                            });

                            var groupFilter = search.createFilter({
                                name: 'custitem_item_supersession_grp_id',
                                operator: search.Operator.EQUALTO,
                                values: itemObj.custitem_item_supersession_grp_id
                            });

                            itemGroupSearch.filters.push(groupFilter);

                            var locationFilter = search.createFilter({
                                name: 'internalid',
                                join: 'inventorylocation',
                                operator: search.Operator.ANYOF,
                                values: intLocation
                            });

                            itemGroupSearch.filters.push(locationFilter);

                            var itemGroupResults = getAllResults(itemGroupSearch);

                            log.debug('itemGroupResults', itemGroupResults);

                            if(itemGroupResults.length > 1){

                                var arrAvailQty = [];
                                var availQty = 0;
                                var arrItems = [];

                                for(y=0;y<itemGroupResults.length;y++){

                                    var avail = itemGroupResults[y].getValue('locationquantityavailable') || 0;

                                    availQty = availQty + parseInt(avail);

                                    arrAvailQty.push(avail);

                                    arrItems.push(itemGroupResults[y].getValue('itemid'));
                                }
                                log.debug('arrItems', arrItems);
                                log.debug('arrAvailQty', arrAvailQty);
                                log.debug('availQty', availQty);

                                var breakdown = '';

                                var message = 'There is a total of ' + availQty + ' quantity among different versions of this item from the same supersession group. The breakdown is: ' + '\n';
                                var totalAvailable = 0;     // TI 16 Sept 7 2022

                                for(g=0;g<arrItems.length;g++){

                                    breakdown = breakdown + arrItems[g] + ' : ' + arrAvailQty[g] + '\n';
                                    totalAvailable += arrAvailQty[g];
                                }

                                if (totalAvailable !== 0) {     // TI 16 Sept 7 2022
                                    message = message + breakdown;
                                    log.debug('message', message);
                                    alert(message);
                                }
                            }
                    }
            }
            catch(err){

                log.error('Error', err);
            }  
        }
        
        return;
    }

    function isEmpty(stValue)
	{
	       return ((stValue === '' || stValue == null || stValue == undefined)
	             || (stValue.constructor === Array && stValue.length == 0)
	             || (stValue.constructor === Object && (function(v){for(var k in v)return false;return true;})(stValue)));
	};

	function getAllResults(objSearch, maxResults)
    {
        var intPageSize = 1000;
        // limit page size if the maximum is less than 1000
        if (maxResults && maxResults < 1000) {
            intPageSize = maxResults;
        }
        var objResultSet = objSearch.runPaged({
            pageSize : intPageSize
        });
        var arrReturnSearchResults = [];
        var j = objResultSet.pageRanges.length;
        // retrieve the correct number of pages. page count = maximum / 1000
        if (j && maxResults) {
            j = Math.min(Math.ceil(maxResults / intPageSize), j);
        }
        for (var i = 0; i < j; i++) {
            var objResultSlice = objResultSet.fetch({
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

        fieldChanged: fieldChanged
    };
    
});
