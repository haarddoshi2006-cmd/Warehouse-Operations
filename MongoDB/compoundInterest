const readline = require('readline');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

function calculateCompoundInterest(principal, rate, timesCompounded, years) {
    let amount = principal * Math.pow((1 + rate / timesCompounded), timesCompounded * years);
    let interest = amount - principal;
    return { totalAmount: amount.toFixed(2), interestEarned: interest.toFixed(2) };
}

rl.question("Enter Principal Amount ($): ", (principal) => {
    rl.question("Enter Annual Interest Rate (%): ", (rate) => {
        rl.question("Enter Times Compounded Per Year: ", (timesCompounded) => {
            rl.question("Enter Number of Years: ", (years) => {
                let result = calculateCompoundInterest(
                    parseFloat(principal),
                    parseFloat(rate) / 100,
                    parseInt(timesCompounded),
                    parseInt(years)
                );

                console.log(`\nTotal Amount: $${result.totalAmount}`);
                console.log(`Interest Earned: $${result.interestEarned}`);
                
                rl.close();
            });
        });
    });
});